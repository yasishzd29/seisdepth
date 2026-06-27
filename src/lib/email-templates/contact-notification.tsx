import * as React from 'react'
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  name?: string
  email?: string
  subject?: string
  message?: string
  submittedAt?: string
}

const ContactNotificationEmail = ({
  name = 'Unknown',
  email = 'unknown@example.com',
  subject = '(no subject)',
  message = '',
  submittedAt,
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`New contact from ${name}: ${subject}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>New contact message</Heading>
        <Text style={muted}>
          Someone just submitted the contact form on SeisDepth.
        </Text>

        <Section style={card}>
          <Text style={label}>From</Text>
          <Text style={value}>
            {name} &lt;<Link href={`mailto:${email}`} style={link}>{email}</Link>&gt;
          </Text>

          <Text style={label}>Subject</Text>
          <Text style={value}>{subject}</Text>

          {submittedAt ? (
            <>
              <Text style={label}>Submitted</Text>
              <Text style={value}>{submittedAt}</Text>
            </>
          ) : null}

          <Hr style={hr} />

          <Text style={label}>Message</Text>
          <Text style={messageStyle}>{message}</Text>
        </Section>

        <Text style={muted}>
          Reply directly to this email to respond to {name}, or open the{' '}
          <Link href="https://seisdepth.com/messages" style={link}>
            admin inbox
          </Link>
          .
        </Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: ContactNotificationEmail,
  subject: (data: Record<string, any>) =>
    `New contact: ${data.subject || data.name || 'message'}`,
  displayName: 'Contact form notification',
  previewData: {
    name: 'Jane Geophysicist',
    email: 'jane@example.com',
    subject: 'Question about Dix conversion',
    message: 'Hi, I am trying to use the Dix model with my own RMS file...',
    submittedAt: new Date().toISOString(),
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '24px', maxWidth: '560px' }
const h1 = { fontSize: '20px', fontWeight: 700, margin: '0 0 8px', color: '#0f172a' }
const muted = { fontSize: '14px', color: '#64748b', margin: '8px 0' }
const card = {
  border: '1px solid #e2e8f0',
  borderRadius: '8px',
  padding: '16px 20px',
  margin: '16px 0',
}
const label = { fontSize: '12px', color: '#64748b', margin: '12px 0 2px', textTransform: 'uppercase' as const, letterSpacing: '0.04em' }
const value = { fontSize: '14px', color: '#0f172a', margin: '0' }
const messageStyle = { fontSize: '14px', color: '#0f172a', whiteSpace: 'pre-wrap' as const, margin: '4px 0 0' }
const hr = { borderColor: '#e2e8f0', margin: '16px 0' }
const link = { color: '#2563eb', textDecoration: 'underline' }
