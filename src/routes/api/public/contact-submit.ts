import * as React from 'react'
import { render } from 'react-email'
import { createClient } from '@supabase/supabase-js'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { TEMPLATES } from '@/lib/email-templates/registry'

const SITE_NAME = 'seisdepth'
const SENDER_DOMAIN = 'notify.seisdepth.com'
const FROM_DOMAIN = 'notify.seisdepth.com'

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  subject: z.string().trim().max(200).optional().nullable(),
  message: z.string().trim().min(1).max(10000),
})

function generateToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function getAdminEmail(supabase: any): Promise<string | null> {
  const { data: roles } = await supabase
    .from('user_roles')
    .select('user_id')
    .eq('role', 'admin')
    .order('created_at', { ascending: true })
    .limit(1)
  const adminId = (roles?.[0] as { user_id?: string } | undefined)?.user_id
  if (!adminId) return null
  const { data: userRes, error } = await supabase.auth.admin.getUserById(adminId)
  if (error) return null
  return userRes.user?.email ?? null
}

export const Route = createFileRoute('/api/public/contact-submit')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
        if (!supabaseUrl || !supabaseServiceKey) {
          return Response.json({ error: 'Server configuration error' }, { status: 500 })
        }

        let body: unknown
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 })
        }
        const parsed = schema.safeParse(body)
        if (!parsed.success) {
          return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
        }
        const input = parsed.data

        const supabase = createClient(supabaseUrl, supabaseServiceKey)

        // Derive user_id from auth token server-side — never trust client input.
        let userId: string | null = null
        const authHeader = request.headers.get('Authorization')
        if (authHeader?.startsWith('Bearer ')) {
          const token = authHeader.slice('Bearer '.length).trim()
          if (token) {
            const { data: userData } = await supabase.auth.getUser(token)
            userId = userData.user?.id ?? null
          }
        }

        // 1. Insert the contact message
        const { error: insertError } = await supabase.from('contact_messages').insert({
          name: input.name,
          email: input.email,
          subject: input.subject || null,
          message: input.message,
          user_id: userId,
        })
        if (insertError) {
          console.error('Failed to insert contact message', insertError)
          return Response.json({ error: 'Failed to save message' }, { status: 500 })
        }

        // 2. Send admin notification (non-fatal if it fails)
        try {
          const adminEmail = await getAdminEmail(supabase)
          if (!adminEmail) {
            console.warn('No admin email found; skipping notification')
            return Response.json({ success: true, notified: false })
          }

          const template = TEMPLATES['contact-notification']
          if (!template) {
            console.warn('contact-notification template missing')
            return Response.json({ success: true, notified: false })
          }

          // Suppression check
          const { data: suppressed } = await supabase
            .from('suppressed_emails')
            .select('id')
            .eq('email', adminEmail.toLowerCase())
            .maybeSingle()
          if (suppressed) {
            return Response.json({ success: true, notified: false, reason: 'suppressed' })
          }

          // Unsubscribe token (one per email)
          const normalized = adminEmail.toLowerCase()
          let unsubscribeToken: string
          const { data: existing } = await supabase
            .from('email_unsubscribe_tokens')
            .select('token, used_at')
            .eq('email', normalized)
            .maybeSingle()
          if (existing && !existing.used_at) {
            unsubscribeToken = existing.token as string
          } else {
            unsubscribeToken = generateToken()
            await supabase
              .from('email_unsubscribe_tokens')
              .upsert(
                { token: unsubscribeToken, email: normalized },
                { onConflict: 'email', ignoreDuplicates: true },
              )
            const { data: stored } = await supabase
              .from('email_unsubscribe_tokens')
              .select('token')
              .eq('email', normalized)
              .maybeSingle()
            if (stored?.token) unsubscribeToken = stored.token as string
          }

          const templateData = {
            name: input.name,
            email: input.email,
            subject: input.subject || '(no subject)',
            message: input.message,
            submittedAt: new Date().toUTCString(),
          }
          const element = React.createElement(template.component, templateData)
          const html = await render(element)
          const text = await render(element, { plainText: true })
          const subject =
            typeof template.subject === 'function'
              ? template.subject(templateData)
              : template.subject

          const messageId = crypto.randomUUID()

          await supabase.from('email_send_log').insert({
            message_id: messageId,
            template_name: 'contact-notification',
            recipient_email: adminEmail,
            status: 'pending',
          })

          const { error: enqueueError } = await supabase.rpc('enqueue_email', {
            queue_name: 'transactional_emails',
            payload: {
              message_id: messageId,
              to: adminEmail,
              from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
              reply_to: input.email,
              sender_domain: SENDER_DOMAIN,
              subject,
              html,
              text,
              purpose: 'transactional',
              label: 'contact-notification',
              idempotency_key: `contact-${messageId}`,
              unsubscribe_token: unsubscribeToken,
              queued_at: new Date().toISOString(),
            },
          })
          if (enqueueError) {
            console.error('Failed to enqueue contact notification', enqueueError)
            await supabase.from('email_send_log').insert({
              message_id: messageId,
              template_name: 'contact-notification',
              recipient_email: adminEmail,
              status: 'failed',
              error_message: 'enqueue failed',
            })
            return Response.json({ success: true, notified: false })
          }
        } catch (err) {
          console.error('Notification send error', err)
          return Response.json({ success: true, notified: false })
        }

        return Response.json({ success: true, notified: true })
      },
    },
  },
})
