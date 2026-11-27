/**
 * Envío de códigos de recuperación. Necesita un proveedor configurado por variables de entorno:
 *  - Correo: RESEND_API_KEY y EMAIL_FROM (https://resend.com)
 *  - SMS:    TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_FROM (https://twilio.com)
 * Si no hay proveedor, devuelven false y la solicitud queda para el administrador.
 */
export function canalDisponible(canal: 'correo' | 'telefono'): boolean {
  if (canal === 'correo') return !!process.env['RESEND_API_KEY'] && !!process.env['EMAIL_FROM'];
  return !!process.env['TWILIO_ACCOUNT_SID'] && !!process.env['TWILIO_AUTH_TOKEN'] && !!process.env['TWILIO_FROM'];
}

export async function enviarCorreo(para: string, asunto: string, texto: string): Promise<boolean> {
  if (!canalDisponible('correo')) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env['RESEND_API_KEY']}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env['EMAIL_FROM'], to: [para], subject: asunto, text: texto }),
    });
    return r.ok;
  } catch (e) {
    console.error('[notificaciones] Error al enviar correo:', e);
    return false;
  }
}

export async function enviarSms(para: string, texto: string): Promise<boolean> {
  if (!canalDisponible('telefono')) return false;
  try {
    const sid = process.env['TWILIO_ACCOUNT_SID'] as string;
    const credenciales = Buffer.from(`${sid}:${process.env['TWILIO_AUTH_TOKEN']}`).toString('base64');
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${credenciales}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: para, From: process.env['TWILIO_FROM'] as string, Body: texto }),
    });
    return r.ok;
  } catch (e) {
    console.error('[notificaciones] Error al enviar SMS:', e);
    return false;
  }
}
