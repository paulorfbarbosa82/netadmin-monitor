export const SUPPORT_EMAIL = "paulo@pbarbosa.net.br"
export const SUPPORT_WHATSAPP_NUMBER = "5514998373978"
export const SUPPORT_WHATSAPP_DISPLAY = "(14) 99837-3978"

/** Builds a prefilled support message with optional error details. */
export function buildSupportMessage(error?: string): string {
  const details = error?.trim()
  return [
    "Olá, encontrei um problema no NetAdmin Monitor.",
    details ? `Detalhes do erro: ${details}` : "",
    `Página: ${typeof window !== "undefined" ? window.location.href : ""}`,
    `Data/hora: ${new Date().toLocaleString("pt-BR")}`,
  ]
    .filter(Boolean)
    .join("\n")
}

export function buildSupportEmailHref(error?: string): string {
  const subject = encodeURIComponent("Ajuda / Erro no NetAdmin Monitor")
  const body = encodeURIComponent(buildSupportMessage(error))
  return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`
}

export function buildSupportWhatsAppHref(error?: string): string {
  return `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(buildSupportMessage(error))}`
}
