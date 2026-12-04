export function whatsappErrorDetails(errors: unknown) {
  const entries = Array.isArray(errors) ? errors : errors ? [errors] : []
  return entries.map((error: any) => ({
    code: error?.code ?? null,
    message: error?.message || error?.title || 'Échec signalé par Meta',
    details: error?.error_data?.details || null,
    traceId: error?.fbtrace_id || null,
  }))
}

export function whatsappFailureReason(errors: unknown) {
  const details = whatsappErrorDetails(errors)
  return details.length ? JSON.stringify(details) : 'Échec de livraison signalé par Meta.'
}

// Un HTTP 200 sur /messages signifie que Meta a accepté la demande, pas que
// le message est livré. Les refus de paiement peuvent arriver par ce webhook.
export function logWhatsAppWebhookErrors(payload: any) {
  for (const entry of payload?.entry || []) {
    for (const change of entry?.changes || []) {
      const value = change?.value
      for (const status of value?.statuses || []) {
        if (status?.status !== 'failed') continue
        console.error('[meta-whatsapp-webhook] delivery_failed', {
          messageId: status.id || null,
          errors: whatsappErrorDetails(status.errors),
        })
      }
      if (value?.errors?.length) {
        console.error('[meta-whatsapp-webhook] provider_error', { errors: whatsappErrorDetails(value.errors) })
      }
      for (const message of value?.messages || []) {
        if (!message?.errors?.length) continue
        console.error('[meta-whatsapp-webhook] message_error', {
          messageId: message.id || null,
          errors: whatsappErrorDetails(message.errors),
        })
      }
    }
  }
}
