"""
Parsing/normalization helpers for CSV/JSON metric imports.
"""
import csv
import io
import json
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional
from uuid import UUID

from app.models.monitoring import MetricQuality, MetricType

METRIC_TYPES = {m.value for m in MetricType}
METRIC_QUALITIES = {q.value for q in MetricQuality}

# Métricas base exibidas por padrão no Monitoramento e em regras de alerta
DEFAULT_METRIC_NAMES = (
    "cpu_usage",
    "memory_usage",
    "interface_traffic_in",
    "interface_traffic_out",
)


def parse_rows(content: bytes, filename: str = "") -> List[Dict[str, Any]]:
    """Accept a CSV or JSON file and return a list of normalized-key dicts."""
    text = content.decode("utf-8-sig").strip()
    if not text:
        raise ValueError("Arquivo vazio")

    if filename.lower().endswith(".json") or text[0] in "[{":
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ValueError(f"JSON inválido: {exc}") from exc
        if isinstance(data, dict):
            for key in ("items", "definitions", "metrics", "data"):
                if isinstance(data.get(key), list):
                    data = data[key]
                    break
            else:
                data = [data]
        if not isinstance(data, list):
            raise ValueError("O JSON deve ser uma lista de objetos")
        rows = []
        for item in data:
            if not isinstance(item, dict):
                raise ValueError("Cada item do JSON deve ser um objeto")
            rows.append({str(k).strip().lower(): v for k, v in item.items()})
        return rows

    first_line = text.splitlines()[0]
    delimiter = ";" if first_line.count(";") > first_line.count(",") else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    if not reader.fieldnames:
        raise ValueError("CSV sem cabeçalho")
    rows = []
    for raw in reader:
        row = {(k or "").strip().lower(): (v.strip() if isinstance(v, str) else v) for k, v in raw.items() if k}
        if any(v not in (None, "") for v in row.values()):
            rows.append(row)
    return rows


def _str(value: Any) -> Optional[str]:
    if value is None:
        return None
    s = str(value).strip()
    return s or None


def _bool(value: Any, default: bool = True) -> bool:
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in ("1", "true", "sim", "yes", "on", "s", "y")


def _int(value: Any, default: Optional[int] = None) -> Optional[int]:
    if value is None or value == "":
        return default
    try:
        return int(float(str(value).strip()))
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Inteiro inválido: {value!r}") from exc


def _float(value: Any) -> Optional[float]:
    if value is None or value == "":
        return None
    try:
        return float(str(value).strip().replace(",", "."))
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Número inválido: {value!r}") from exc


def _json_obj(value: Any) -> Any:
    if value is None or value == "":
        return None
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(str(value))
    except json.JSONDecodeError as exc:
        raise ValueError(f"JSON inválido no campo: {value!r}") from exc


def _csv_list(value: Any) -> List[str]:
    if value is None or value == "":
        return []
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    return [p.strip() for p in str(value).replace(";", ",").split(",") if p.strip()]


def normalize_definition(row: Dict[str, Any]) -> Dict[str, Any]:
    """Validate and normalize one metric definition row."""
    name = _str(row.get("name"))
    if not name:
        raise ValueError("campo 'name' é obrigatório")
    metric_type = (_str(row.get("metric_type")) or "gauge").lower()
    if metric_type not in METRIC_TYPES:
        raise ValueError(f"metric_type inválido: {metric_type!r} (use {', '.join(sorted(METRIC_TYPES))})")
    params = _json_obj(row.get("collection_params")) or {}
    if not isinstance(params, dict):
        raise ValueError("collection_params deve ser um objeto JSON")
    return {
        "name": name[:100],
        "display_name": _str(row.get("display_name")),
        "metric_type": metric_type,
        "unit": (_str(row.get("unit")) or "")[:20] or None,
        "description": _str(row.get("description")),
        "collection_method": (_str(row.get("collection_method")) or "snmp")[:50],
        "collection_params": params,
        "interval_seconds": _int(row.get("interval_seconds"), 60) or 60,
        "retention_days": _int(row.get("retention_days"), 30) or 30,
        "warning_threshold": _float(row.get("warning_threshold")),
        "critical_threshold": _float(row.get("critical_threshold")),
        "tags": _csv_list(row.get("tags")),
        "enabled": _bool(row.get("enabled"), True),
    }


def normalize_metric(
    row: Dict[str, Any],
    resolve_device: Callable[[str], Optional[UUID]],
    resolve_interface: Callable[[str, UUID], Optional[UUID]],
) -> Dict[str, Any]:
    """Validate and normalize one metric sample row (device lookup via callback)."""
    raw_time = row.get("time") or row.get("timestamp")
    if raw_time is None or raw_time == "":
        raise ValueError("campo 'time' é obrigatório")
    if isinstance(raw_time, datetime):
        ts = raw_time if raw_time.tzinfo else raw_time.replace(tzinfo=timezone.utc)
    else:
        try:
            ts = datetime.fromisoformat(str(raw_time).strip().replace("Z", "+00:00"))
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
        except ValueError as exc:
            raise ValueError(f"time inválido (use ISO 8601, ex.: 2026-12-25T12:00:00Z): {raw_time!r}") from exc

    dev_ref = _str(row.get("device_id")) or _str(row.get("device")) or _str(row.get("device_name"))
    device_id = None
    if dev_ref:
        try:
            device_id = UUID(dev_ref)
        except ValueError:
            device_id = resolve_device(dev_ref)
    if not device_id:
        raise ValueError(f"equipamento não encontrado: {dev_ref!r} (informe o UUID ou nome cadastrado)")

    metric_name = _str(row.get("metric_name") or row.get("name"))
    if not metric_name:
        raise ValueError("campo 'metric_name' é obrigatório")

    value = _float(row.get("value"))
    if value is None:
        raise ValueError("campo 'value' é obrigatório")

    metric_type = (_str(row.get("metric_type")) or "gauge").lower()
    if metric_type not in METRIC_TYPES:
        raise ValueError(f"metric_type inválido: {metric_type!r}")

    quality = (_str(row.get("quality")) or "good").lower()
    if quality not in METRIC_QUALITIES:
        raise ValueError(f"quality inválido: {quality!r}")

    labels = _json_obj(row.get("labels")) or {}
    if not isinstance(labels, dict):
        raise ValueError("labels deve ser um objeto JSON")

    iface_ref = _str(row.get("interface_id")) or _str(row.get("interface"))
    interface_id = None
    if iface_ref:
        try:
            interface_id = UUID(iface_ref)
        except ValueError:
            interface_id = resolve_interface(iface_ref, device_id)

    return {
        "time": ts,
        "device_id": device_id,
        "interface_id": interface_id,
        "metric_name": metric_name[:100],
        "metric_type": metric_type,
        "value": value,
        "unit": (_str(row.get("unit")) or "")[:20] or None,
        "labels": labels,
        "source": (_str(row.get("source")) or "import")[:50],
        "source_item_id": _str(row.get("source_item_id")),
        "quality": quality,
    }
