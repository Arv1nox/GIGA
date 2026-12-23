// Supabase Edge Function: emails the customer and the provider when a booking is confirmed, completed (receipt attached) or declined.
// Triggered by a Database Webhook on the `bookings` table (UPDATE). Setup steps are in supabase/booking-emails.md.
import { createClient } from 'npm:@supabase/supabase-js@2';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const EMAIL_FROM = Deno.env.get('EMAIL_FROM') ?? ''; // e.g. "Gibo <no-reply@yourdomain.com>" (a domain verified in Resend)
const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET') ?? '';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

// KEEP IN SYNC with constants/commission.ts in the app.
const RATES: Record<string, number> = { art: 0.12, carpentry: 0.1, plumbing: 0.1, cleaning: 0.1, health: 0.1, catering: 0.1, landscaping: 0.1, other: 0.1 };
const LABELS: Record<string, string> = { art: 'Art services', carpentry: 'Carpentry', plumbing: 'Plumbing', cleaning: 'Cleaning', health: "Doctor's Visit", catering: 'Catering', landscaping: 'Landscaping', other: 'Other services' };
const ART = /\b(art|arts|artwork|artworks|artist|painting|paintings|painter|mural|murals|portrait|portraits|illustration|illustrations|illustrator|drawing|drawings|sketch|sketches|sketching|calligraphy|handmade|crafts?|digital art|fan art|commissioned art)\b/i;

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

type Booking = {
  id: string; service_id: string; service_title: string; provider_name: string; owner_id: string; customer_id: string;
  customer_name: string; service_area: string; scheduled_date: string; time_slot: string; payment_method: string; total: number; status: string;
};

function receiptNumber(id: string) {
  return `GIG-${id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-6).padStart(6, '0')}`;
}

function whenText(b: Booking) {
  const d = new Date(`${String(b.scheduled_date).slice(0, 10)}T12:00:00`);
  const day = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
  const time = b.time_slot && !String(b.time_slot).startsWith('Flexible') ? b.time_slot : '';
  return [day, time].filter(Boolean).join(' · ') || 'Date not set';
}

function rowsHtml(rows: [string, string][]) {
  return rows.map(([l, v]) => `<tr><td style="padding:6px 0;color:#5B667F;font-size:13px">${esc(l)}</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:13px">${esc(v)}</td></tr>`).join('');
}

function page(title: string, intro: string, rows: [string, string][], footer: string) {
  return `<!doctype html><html><body style="margin:0;background:#F5F8FF;font-family:Arial,Helvetica,sans-serif;color:#16213E">
<div style="max-width:480px;margin:0 auto;padding:24px"><div style="background:#fff;border-radius:18px;padding:24px">
<div style="font-size:22px;font-weight:800">Gibo</div>
<div style="font-size:18px;font-weight:800;margin-top:14px">${esc(title)}</div>
<p style="font-size:14px;line-height:21px;color:#5B667F">${esc(intro)}</p>
<table style="width:100%;border-collapse:collapse;border-top:1px solid #DDE3F0;border-bottom:1px solid #DDE3F0">${rowsHtml(rows)}</table>
<p style="font-size:12px;line-height:18px;color:#5B667F">${esc(footer)}</p></div></div></body></html>`;
}

function toBase64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function userEmail(id: string) {
  const { data } = await admin.auth.admin.getUserById(id);
  return data.user?.email ?? null;
}

async function send(to: string, subject: string, html: string, attachment?: { filename: string; html: string }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, html, ...(attachment ? { attachments: [{ filename: attachment.filename, content: toBase64(attachment.html) }] } : {}) }),
  });
  if (!res.ok) console.error('Resend error', res.status, await res.text());
}

Deno.serve(async (req) => {
  if (!WEBHOOK_SECRET || req.headers.get('authorization') !== `Bearer ${WEBHOOK_SECRET}`) return new Response('Unauthorized', { status: 401 });
  if (!RESEND_API_KEY || !EMAIL_FROM) return new Response('Email is not configured', { status: 500 });

  const payload = await req.json().catch(() => null);
  const b = payload?.record as Booking | undefined;
  const old = payload?.old_record as Partial<Booking> | undefined;
  if (payload?.type !== 'UPDATE' || !b || b.status === old?.status || !['confirmed', 'completed', 'declined'].includes(b.status)) return new Response('Ignored');

  const { data: svc } = await admin.from('services').select('category,title,subtitle').eq('id', b.service_id).maybeSingle();
  const group = ART.test(`${b.service_title} ${svc?.subtitle ?? ''}`) || svc?.category === 'art' ? 'art' : (svc?.category && svc.category in RATES ? svc.category : 'other');
  const { data: items, error } = await admin.from('booking_items').select('title,subtitle,price,category').eq('booking_id',b.id).order('position');
  if (error) return new Response('Cannot load receipt items', {status:500});
  const listed = items.reduce((sum,i)=>sum+Number(i.price),0);
  const rate = listed ? items.reduce((sum,i)=>sum+Number(i.price)*(ART.test(i.title+' '+i.subtitle)?RATES.art:RATES[i.category]??RATES.other),0)/listed : RATES[group];
  const total = Number(b.total) || 0;
  const commission = round2(total * rate);
  const ref = receiptNumber(b.id);
  const [customerEmail, providerEmail] = await Promise.all([userEmail(b.customer_id), userEmail(b.owner_id)]);

  const base: [string, string][] = [
    ['Booking ID',b.id], ['Services',String(items.length || 1)],
    ...(items.length ? items.map(item=>[item.title,'Listed '+peso(Number(item.price))] as [string,string]) : [['Service',b.service_title] as [string,string]]), ['Provider', b.provider_name], ['Customer', b.customer_name], ['Date', whenText(b)],
    ...(b.service_area ? [['Area', b.service_area] as [string, string]] : []), ['Payment', b.payment_method], ['Reference', ref],
  ];

  if (b.status === 'confirmed') {
    const rows: [string, string][] = [...base, ['Total', peso(total)]];
    const intro = 'The booking below is confirmed. Pay the provider directly using the agreed method.';
    if (customerEmail) await send(customerEmail, `Booking confirmed: ${b.service_title}`, page('Your booking is confirmed', intro, rows, 'Payment goes straight to the provider. Gibo does not hold your money.'));
    if (providerEmail) await send(providerEmail, `Booking confirmed: ${b.service_title}`, page('Booking confirmed', `${b.customer_name}'s booking is confirmed.`, [...base, ['Total', peso(total)], [`Gibo commission (${items.length>1?'Blended rate':LABELS[group]}, ${Number((rate * 100).toFixed(2))}%)`, peso(commission)], ['You receive', peso(round2(total - commission))]], 'The commission is sent to Gibo after the job is completed.'));
  } else if (b.status === 'completed') {
    const customerRows: [string, string][] = [...base, ['Total', peso(total)]];
    const providerRows: [string, string][] = [...base, ['Job total', peso(total)], [`Gibo commission (${items.length>1?'Blended rate':LABELS[group]}, ${Number((rate * 100).toFixed(2))}%)`, `- ${peso(commission)}`], ['You receive', peso(round2(total - commission))]];
    const cHtml = page(`Receipt ${ref}`, 'Your job is completed. Your receipt is below and attached to this email.', customerRows, 'Payment goes straight to the provider. Thank you for using Gibo!');
    const pHtml = page(`Receipt ${ref}`, 'The job is completed. Your receipt is below and attached to this email.', providerRows, `Please send the ${peso(commission)} commission to Gibo using ${ref} as the reference.`);
    if (customerEmail) await send(customerEmail, `Your receipt ${ref}`, cHtml, { filename: `Gibo-receipt-${ref}.html`, html: cHtml });
    if (providerEmail) await send(providerEmail, `Receipt ${ref}: commission due ${peso(commission)}`, pHtml, { filename: `Gibo-receipt-${ref}.html`, html: pHtml });
  } else if (customerEmail) {
    await send(customerEmail, `Booking declined: ${b.service_title}`, page('Your booking was declined', 'The provider could not take this booking. You can try another provider in the app.', base, 'No payment was taken.'));
  }
  return new Response('OK');
});