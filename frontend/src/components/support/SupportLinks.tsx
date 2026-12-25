import { Mail, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  SUPPORT_EMAIL,
  SUPPORT_WHATSAPP_DISPLAY,
  buildSupportEmailHref,
  buildSupportWhatsAppHref,
} from "@/lib/support"

interface SupportLinksProps {
  error?: string
  className?: string
  variant?: "default" | "outline" | "secondary"
  size?: "default" | "sm" | "lg"
}

export function SupportLinks({
  error,
  className,
  variant = "default",
  size = "default",
}: SupportLinksProps) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Button asChild variant={variant} size={size}>
        <a href={buildSupportEmailHref(error)}>
          <Mail className="mr-2 h-4 w-4" />
          E-mail: {SUPPORT_EMAIL}
        </a>
      </Button>
      <Button asChild variant={variant === "default" ? "outline" : variant} size={size}>
        <a
          href={buildSupportWhatsAppHref(error)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle className="mr-2 h-4 w-4" />
          WhatsApp: {SUPPORT_WHATSAPP_DISPLAY}
        </a>
      </Button>
    </div>
  )
}
