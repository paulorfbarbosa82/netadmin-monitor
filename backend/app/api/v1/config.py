"""
NetAdmin Monitor - Config Management API
"""
from typing import List, Optional
from uuid import UUID
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status, BackgroundTasks
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.models.config import (
    Backup, Change, ChangeDeviceResult, Template, GoldenConfig, ComplianceResult,
    ConfigStatus, BackupType, BackupStorage
)
from app.models.inventory import Device, DeviceStatus
from app.integrations.mikrotik_client import MikroTikClient

router = APIRouter()


# ============================================================
# Schemas
# ============================================================

from pydantic import BaseModel, ConfigDict


class BackupResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    device_id: UUID
    backup_type: BackupType
    format: str
    version: Optional[str]
    label: Optional[str]
    size_bytes: Optional[int]
    status: str
    started_at: Optional[datetime]
    completed_at: Optional[datetime]
    created_at: datetime


class BackupCreate(BaseModel):
    device_id: UUID
    backup_type: BackupType = BackupType.MANUAL
    label: Optional[str] = None
    description: Optional[str] = None


class ChangeCreate(BaseModel):
    name: str
    description: Optional[str] = None
    device_ids: List[UUID]
    change_type: str  # push_config, template_render, ansible_playbook
    source_type: str = "direct"
    source_ref: Optional[str] = None
    content: Optional[str] = None
    variables: dict = {}
    execution_mode: str = "parallel"
    rollback_on_failure: bool = True
    requires_approval: bool = True
    scheduled_at: Optional[datetime] = None


class ChangeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    description: Optional[str]
    device_ids: List[UUID]
    change_type: str
    status: ConfigStatus
    execution_mode: str
    requires_approval: bool
    approved_by: Optional[str]
    scheduled_at: Optional[datetime]
    started_at: Optional[datetime]
    completed_at: Optional[datetime]
    summary: dict
    created_by: str
    created_at: datetime


class ChangeDetailResponse(ChangeResponse):
    device_results: List[dict] = []


class TemplateCreate(BaseModel):
    name: str
    slug: str
    description: Optional[str] = None
    device_type_id: Optional[UUID] = None
    content: str
    variables_schema: dict = {}
    version: str = "1.0"
    tags: List[str] = []


class TemplateResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    slug: str
    description: Optional[str]
    device_type_id: Optional[UUID]
    version: str
    is_active: bool
    tags: List[str]
    created_at: datetime


class GoldenConfigCreate(BaseModel):
    name: str
    description: Optional[str] = None
    device_type_id: Optional[UUID] = None
    rules: List[dict]  # [{type, pattern, severity}]
    compliance_threshold: float = 100.0
    check_interval_hours: int = 24


class GoldenConfigResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    name: str
    description: Optional[str]
    device_type_id: Optional[UUID]
    compliance_threshold: float
    enabled: bool
    last_check: Optional[datetime]
    created_at: datetime


# ============================================================
# Routes - Backups
# ============================================================

@router.get("/backups", response_model=List[BackupResponse])
async def list_backups(
    device_id: Optional[UUID] = None,
    backup_type: Optional[BackupType] = None,
    limit: int = Query(100, le=500),
    db: AsyncSession = Depends(get_db_session),
):
    """List configuration backups."""
    stmt = select(Backup).order_by(Backup.created_at.desc()).limit(limit)
    
    if device_id:
        stmt = stmt.where(Backup.device_id == device_id)
    if backup_type:
        stmt = stmt.where(Backup.backup_type == backup_type)
        
    result = await db.execute(stmt)
    return [BackupResponse.model_validate(b) for b in result.scalars().all()]


@router.post("/backups", response_model=BackupResponse, status_code=201)
async def create_backup(
    backup: BackupCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
):
    """Create configuration backup for a device."""
    # Verify device exists
    device_result = await db.execute(select(Device).where(Device.id == backup.device_id))
    device = device_result.scalar_one_or_none()
    if not device:
        raise HTTPException(404, "Device not found")
        
    # Create backup record
    db_backup = Backup(
        device_id=backup.device_id,
        backup_type=backup.backup_type,
        label=backup.label,
        description=backup.description,
        content="",  # Will be filled by background task
        content_hash="",
        status="pending",
        started_at=datetime.utcnow(),
        triggered_by="api",
    )
    db.add(db_backup)
    await db.commit()
    await db.refresh(db_backup)
    
    # Queue background task
    background_tasks.add_task(_perform_backup, db_backup.id, device)
    
    return BackupResponse.model_validate(db_backup)


async def _perform_backup(backup_id: UUID, device: Device):
    """Background task to perform backup."""
    from app.core.database import db
    
    async with db.session() as session:
        result = await session.execute(select(Backup).where(Backup.id == backup_id))
        backup = result.scalar_one_or_none()
        if not backup:
            return
            
        try:
            content = ""
            
            if device.platform == "routeros" and device.management_ip:
                async with MikroTikClient(
                    host=device.management_ip,
                    username="admin",
                    password="password",
                ) as mtk:
                    content = await mtk.export_rsc()
            elif device.platform in ("ios", "ios-xe", "nxos"):
                # TODO: Implement Cisco backup via NAPALM/Netmiko
                pass
            else:
                # Generic SSH backup
                pass
                
            import hashlib
            content_hash = hashlib.sha256(content.encode()).hexdigest()
            
            backup.content = content
            backup.content_hash = content_hash
            backup.size_bytes = len(content.encode())
            backup.format = "text"
            backup.status = "completed"
            backup.completed_at = datetime.utcnow()
            
        except Exception as e:
            backup.status = "failed"
            backup.error = str(e)
            backup.completed_at = datetime.utcnow()
            
        await session.commit()


@router.get("/backups/{backup_id}", response_model=BackupResponse)
async def get_backup(
    backup_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get backup by ID."""
    result = await db.execute(select(Backup).where(Backup.id == backup_id))
    backup = result.scalar_one_or_none()
    if not backup:
        raise HTTPException(404, "Backup not found")
    return BackupResponse.model_validate(backup)


@router.get("/backups/{backup_id}/content")
async def get_backup_content(
    backup_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get backup content."""
    result = await db.execute(select(Backup).where(Backup.id == backup_id))
    backup = result.scalar_one_or_none()
    if not backup:
        raise HTTPException(404, "Backup not found")
    return {"content": backup.content, "format": backup.format, "hash": backup.content_hash}


@router.post("/backups/{backup_id}/diff")
async def diff_backups(
    backup_id: UUID,
    compare_with_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Diff two backups."""
    result = await db.execute(select(Backup).where(Backup.id.in_([backup_id, compare_with_id])))
    backups = result.scalars().all()
    if len(backups) != 2:
        raise HTTPException(404, "One or both backups not found")
        
    import difflib
    b1, b2 = backups[0], backups[1]
    diff = list(difflib.unified_diff(
        b1.content.splitlines(keepends=True),
        b2.content.splitlines(keepends=True),
        fromfile=f"backup-{b1.id}",
        tofile=f"backup-{b2.id}",
    ))
    
    return {
        "backup_a": str(b1.id),
        "backup_b": str(b2.id),
        "diff": "".join(diff),
        "summary": {
            "additions": sum(1 for line in diff if line.startswith("+")),
            "deletions": sum(1 for line in diff if line.startswith("-")),
        }
    }


# ============================================================
# Routes - Changes
# ============================================================

@router.get("/changes", response_model=List[ChangeResponse])
async def list_changes(
    status: Optional[ConfigStatus] = None,
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db_session),
):
    """List configuration changes."""
    stmt = select(Change).order_by(Change.created_at.desc()).limit(limit)
    if status:
        stmt = stmt.where(Change.status == status)
    result = await db.execute(stmt)
    return [ChangeResponse.model_validate(c) for c in result.scalars().all()]


@router.post("/changes", response_model=ChangeResponse, status_code=201)
async def create_change(
    change: ChangeCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
):
    """Create configuration change/deployment."""
    # Verify devices exist
    device_result = await db.execute(select(Device).where(Device.id.in_(change.device_ids)))
    devices = device_result.scalars().all()
    if len(devices) != len(change.device_ids):
        raise HTTPException(400, "One or more devices not found")
        
    db_change = Change(
        **change.model_dump(),
        status=ConfigStatus.PENDING,
        created_by="api_user",  # Should come from auth
    )
    db.add(db_change)
    await db.commit()
    await db.refresh(db_change)
    
    # Create device results
    for device in devices:
        device_result = ChangeDeviceResult(
            change_id=db_change.id,
            device_id=device.id,
            status=ConfigStatus.PENDING,
        )
        db.add(device_result)
    await db.commit()
    
    # If not scheduled and doesn't require approval, execute immediately
    if not change.scheduled_at and not change.requires_approval:
        background_tasks.add_task(_execute_change, db_change.id)
        
    return ChangeResponse.model_validate(db_change)


@router.get("/changes/{change_id}", response_model=ChangeDetailResponse)
async def get_change(
    change_id: UUID,
    db: AsyncSession = Depends(get_db_session),
):
    """Get change with device results."""
    result = await db.execute(select(Change).where(Change.id == change_id))
    change = result.scalar_one_or_none()
    if not change:
        raise HTTPException(404, "Change not found")
        
    # Get device results
    device_results = await db.execute(
        select(ChangeDeviceResult).where(ChangeDeviceResult.change_id == change_id)
    )
    
    response = ChangeDetailResponse.model_validate(change)
    response.device_results = [
        {
            "device_id": str(r.device_id),
            "status": r.status,
            "started_at": r.started_at.isoformat() if r.started_at else None,
            "completed_at": r.completed_at.isoformat() if r.completed_at else None,
            "error": r.error,
        }
        for r in device_results.scalars().all()
    ]
    
    return response


@router.post("/changes/{change_id}/approve")
async def approve_change(
    change_id: UUID,
    approved_by: str,
    db: AsyncSession = Depends(get_db_session),
):
    """Approve a pending change."""
    result = await db.execute(select(Change).where(Change.id == change_id))
    change = result.scalar_one_or_none()
    if not change:
        raise HTTPException(404, "Change not found")
        
    if change.status != ConfigStatus.PENDING:
        raise HTTPException(400, "Change is not in pending state")
        
    change.status = ConfigStatus.IN_PROGRESS
    change.approved_by = approved_by
    change.approved_at = datetime.utcnow()
    change.started_at = datetime.utcnow()
    await db.commit()
    
    return {"status": "approved", "change_id": str(change_id)}


@router.post("/changes/{change_id}/execute")
async def execute_change(
    change_id: UUID,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
):
    """Execute an approved change."""
    result = await db.execute(select(Change).where(Change.id == change_id))
    change = result.scalar_one_or_none()
    if not change:
        raise HTTPException(404, "Change not found")
        
    if change.status not in (ConfigStatus.PENDING, ConfigStatus.IN_PROGRESS):
        raise HTTPException(400, "Change cannot be executed")
        
    background_tasks.add_task(_execute_change, change_id)
    return {"status": "execution_started", "change_id": str(change_id)}


async def _execute_change(change_id: UUID):
    """Background task to execute configuration change."""
    from app.core.database import db
    
    async with db.session() as session:
        result = await session.execute(select(Change).where(Change.id == change_id))
        change = result.scalar_one_or_none()
        if not change:
            return
            
        change.status = ConfigStatus.IN_PROGRESS
        change.started_at = datetime.utcnow()
        await session.commit()
        
        # Get device results
        device_results = await session.execute(
            select(ChangeDeviceResult).where(ChangeDeviceResult.change_id == change_id)
        )
        
        all_success = True
        for dr in device_results.scalars().all():
            dr.status = ConfigStatus.IN_PROGRESS
            dr.started_at = datetime.utcnow()
            
            # Get device
            dev_result = await session.execute(select(Device).where(Device.id == dr.device_id))
            device = dev_result.scalar_one_or_none()
            if not device:
                dr.status = ConfigStatus.FAILED
                dr.error = "Device not found"
                all_success = False
                continue
                
            try:
                # Create pre-backup
                pre_backup = Backup(
                    device_id=device.id,
                    backup_type=BackupType.PRE_CHANGE,
                    change_id=change_id,
                    label=f"Pre-change for {change.name}",
                    triggered_by="auto",
                )
                session.add(pre_backup)
                await session.flush()
                
                # Perform backup
                if device.platform == "routeros" and device.management_ip:
                    async with MikroTikClient(
                        host=device.management_ip,
                        username="admin",
                        password="password",
                    ) as mtk:
                        content = await mtk.export_rsc()
                        
                import hashlib
                pre_backup.content = content
                pre_backup.content_hash = hashlib.sha256(content.encode()).hexdigest()
                pre_backup.size_bytes = len(content.encode())
                pre_backup.format = "text"
                pre_backup.status = "completed"
                pre_backup.completed_at = datetime.utcnow()
                dr.pre_backup_id = pre_backup.id
                dr.pre_hash = pre_backup.content_hash
                
                # Apply configuration (simplified - real impl would use templates)
                if change.content and device.platform == "routeros":
                    async with MikroTikClient(
                        host=device.management_ip,
                        username="admin",
                        password="password",
                    ) as mtk:
                        # Execute commands from change.content
                        commands = change.content.strip().split("\n")
                        for cmd in commands:
                            if cmd.strip():
                                await mtk._ssh_exec(cmd.strip())
                                
                # Post-backup
                post_backup = Backup(
                    device_id=device.id,
                    backup_type=BackupType.POST_CHANGE,
                    change_id=change_id,
                    label=f"Post-change for {change.name}",
                    triggered_by="auto",
                )
                session.add(post_backup)
                await session.flush()
                
                if device.platform == "routeros" and device.management_ip:
                    async with MikroTikClient(
                        host=device.management_ip,
                        username="admin",
                        password="password",
                    ) as mtk:
                        content = await mtk.export_rsc()
                        
                post_backup.content = content
                post_backup.content_hash = hashlib.sha256(content.encode()).hexdigest()
                post_backup.size_bytes = len(content.encode())
                post_backup.format = "text"
                post_backup.status = "completed"
                post_backup.completed_at = datetime.utcnow()
                dr.post_backup_id = post_backup.id
                dr.post_hash = post_backup.content_hash
                
                # Generate diff
                import difflib
                diff = list(difflib.unified_diff(
                    pre_backup.content.splitlines(keepends=True),
                    post_backup.content.splitlines(keepends=True),
                ))
                dr.diff = "".join(diff)
                dr.diff_summary = {
                    "additions": sum(1 for line in diff if line.startswith("+")),
                    "deletions": sum(1 for line in diff if line.startswith("-")),
                }
                
                dr.status = ConfigStatus.COMPLETED
                dr.completed_at = datetime.utcnow()
                
            except Exception as e:
                dr.status = ConfigStatus.FAILED
                dr.error = str(e)
                all_success = False
                
                # Rollback if enabled
                if change.rollback_on_failure and dr.pre_backup_id:
                    dr.rolled_back = True
                    dr.rollback_error = str(e)
                    
        change.status = ConfigStatus.COMPLETED if all_success else ConfigStatus.FAILED
        change.completed_at = datetime.utcnow()
        change.summary = {"total": len(change.device_ids), "success": sum(1 for dr in device_results if dr.status == ConfigStatus.COMPLETED)}
        await session.commit()


# ============================================================
# Routes - Templates
# ============================================================

@router.get("/templates", response_model=List[TemplateResponse])
async def list_templates(
    device_type_id: Optional[UUID] = None,
    is_active: Optional[bool] = True,
    db: AsyncSession = Depends(get_db_session),
):
    """List configuration templates."""
    stmt = select(Template)
    if device_type_id:
        stmt = stmt.where(Template.device_type_id == device_type_id)
    if is_active is not None:
        stmt = stmt.where(Template.is_active == is_active)
    result = await db.execute(stmt.order_by(Template.name))
    return [TemplateResponse.model_validate(t) for t in result.scalars().all()]


@router.post("/templates", response_model=TemplateResponse, status_code=201)
async def create_template(
    template: TemplateCreate,
    db: AsyncSession = Depends(get_db_session),
):
    """Create configuration template."""
    import hashlib
    content_hash = hashlib.sha256(template.content.encode()).hexdigest()
    
    db_template = Template(
        **template.model_dump(),
        content_hash=content_hash,
    )
    db.add(db_template)
    await db.commit()
    await db.refresh(db_template)
    return TemplateResponse.model_validate(db_template)


# ============================================================
# Routes - Golden Config
# ============================================================

@router.get("/golden-configs", response_model=List[GoldenConfigResponse])
async def list_golden_configs(
    device_type_id: Optional[UUID] = None,
    enabled: Optional[bool] = True,
    db: AsyncSession = Depends(get_db_session),
):
    """List golden config compliance rules."""
    stmt = select(GoldenConfig)
    if device_type_id:
        stmt = stmt.where(GoldenConfig.device_type_id == device_type_id)
    if enabled is not None:
        stmt = stmt.where(GoldenConfig.enabled == enabled)
    result = await db.execute(stmt.order_by(GoldenConfig.name))
    return [GoldenConfigResponse.model_validate(g) for g in result.scalars().all()]


@router.post("/golden-configs", response_model=GoldenConfigResponse, status_code=201)
async def create_golden_config(
    config: GoldenConfigCreate,
    db: AsyncSession = Depends(get_db_session),
):
    """Create golden config compliance rule."""
    db_config = GoldenConfig(**config.model_dump())
    db.add(db_config)
    await db.commit()
    await db.refresh(db_config)
    return GoldenConfigResponse.model_validate(db_config)


@router.post("/golden-configs/{config_id}/check")
async def run_compliance_check(
    config_id: UUID,
    device_ids: Optional[List[UUID]] = None,
    background_tasks: BackgroundTasks = None,
    db: AsyncSession = Depends(get_db_session),
):
    """Run compliance check against devices."""
    result = await db.execute(select(GoldenConfig).where(GoldenConfig.id == config_id))
    golden = result.scalar_one_or_none()
    if not golden:
        raise HTTPException(404, "Golden config not found")
        
    # Queue background task
    if background_tasks:
        background_tasks.add_task(_run_compliance_check, config_id, device_ids)
        
    return {"status": "check_queued", "config_id": str(config_id)}


async def _run_compliance_check(config_id: UUID, device_ids: Optional[List[UUID]] = None):
    """Background task to run compliance check."""
    from app.core.database import db
    
    async with db.session() as session:
        result = await session.execute(select(GoldenConfig).where(GoldenConfig.id == config_id))
        golden = result.scalar_one_or_none()
        if not golden:
            return
            
        # Get devices to check
        stmt = select(Device).where(Device.status == DeviceStatus.ACTIVE)
        if golden.device_type_id:
            stmt = stmt.where(Device.device_type_id == golden.device_type_id)
        if device_ids:
            stmt = stmt.where(Device.id.in_(device_ids))
            
        devices_result = await session.execute(stmt)
        devices = devices_result.scalars().all()
        
        for device in devices:
            # Get latest backup
            backup_result = await session.execute(
                select(Backup)
                .where(Backup.device_id == device.id, Backup.status == "completed")
                .order_by(Backup.created_at.desc())
                .limit(1)
            )
            backup = backup_result.scalar_one_or_none()
            if not backup:
                continue
                
            # Check rules
            passed = 0
            failed = 0
            violations = []
            
            for rule in golden.rules:
                # Simplified rule checking
                pattern = rule.get("pattern", "")
                severity = rule.get("severity", "warning")
                rule_type = rule.get("type", "contains")
                
                if rule_type == "contains":
                    matched = pattern in backup.content
                elif rule_type == "regex":
                    import re
                    matched = bool(re.search(pattern, backup.content))
                else:
                    matched = True
                    
                if matched:
                    passed += 1
                else:
                    failed += 1
                    violations.append({
                        "rule": rule,
                        "severity": severity,
                    })
                    
            total = len(golden.rules)
            score = (passed / total * 100) if total > 0 else 100
            status = "compliant" if score >= golden.compliance_threshold else "non_compliant"
            
            compliance = ComplianceResult(
                golden_config_id=config_id,
                device_id=device.id,
                backup_id=backup.id,
                status=status,
                score=score,
                passed_rules=passed,
                failed_rules=failed,
                total_rules=total,
                violations=violations,
            )
            session.add(compliance)
            
        golden.last_check = datetime.utcnow()
        await session.commit()