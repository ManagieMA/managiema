'use client'

import { useState } from 'react'
import type { Locale } from '../content'
import { ContactSchema } from '../lib/contact-schema'
import type { Messages } from '../lib/messages'

type Props = { locale: Locale; messages: Messages }

type FormState = {
  name: string
  email: string
  message: string
  company: string
}

type Errors = Partial<Record<keyof FormState, string>>

export function ContactForm({ locale, messages }: Props) {
  const c = messages.contact
  const common = messages.common
  const [form, setForm] = useState<FormState>({ name: '', email: '', message: '', company: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [status, setStatus] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle')
  const [serverError, setServerError] = useState<string>('')

  function validate(next: FormState): Errors {
    const result = ContactSchema.safeParse({ ...next, locale })
    if (result.success) return {}
    const e: Errors = {}
    for (const issue of result.error.issues) {
      const field = issue.path[0]
      if (field === 'name' || field === 'email' || field === 'message') {
        if (e[field]) continue
        e[field] =
          field === 'email'
            ? next.email.trim()
              ? common.invalidEmail
              : common.required
            : field === 'message'
              ? next.message.trim()
                ? common.invalidMessage
                : common.required
              : common.required
      }
    }
    return e
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setServerError('')
    const nextErrors = validate(form)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      setStatus('error')
      return
    }
    setStatus('submitting')
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, locale }),
      })
      const data = (await res.json()) as { ok?: boolean; mailto?: string; error?: string }
      if (!res.ok || !data.ok || !data.mailto) {
        setServerError(data.error ?? c.serverError)
        setStatus('error')
        return
      }
      window.location.href = data.mailto
      setStatus('sent')
    } catch {
      setServerError(c.serverError)
      setStatus('error')
    }
  }

  function set<K extends keyof FormState>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  return (
    <form className="form-card" onSubmit={(event) => void onSubmit(event)} noValidate>
      <h2>{c.formTitle}</h2>

      {status === 'error' && Object.keys(errors).length > 0 ? (
        <div className="form-banner error" role="alert">
          {common.errorSummary}
        </div>
      ) : null}
      {status === 'error' && serverError ? (
        <div className="form-banner error" role="alert">
          {serverError}
        </div>
      ) : null}
      {status === 'sent' ? (
        <div className="form-banner success" role="status">
          {common.formSent}
        </div>
      ) : null}

      <div className="hp-field" aria-hidden="true">
        <label htmlFor="company">{c.honeypot}</label>
        <input
          id="company"
          name="company"
          tabIndex={-1}
          autoComplete="off"
          value={form.company}
          onChange={(e) => set('company', e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="name">{c.name}</label>
        <input
          id="name"
          name="name"
          autoComplete="name"
          required
          placeholder={c.namePlaceholder}
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={errors.name ? 'name-error' : undefined}
        />
        {errors.name ? (
          <p className="field-error" id="name-error" role="alert">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label htmlFor="email">{c.email}</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          placeholder={c.emailPlaceholder}
          value={form.email}
          onChange={(e) => set('email', e.target.value)}
          aria-invalid={errors.email ? 'true' : undefined}
          aria-describedby={errors.email ? 'email-error' : undefined}
        />
        {errors.email ? (
          <p className="field-error" id="email-error" role="alert">
            {errors.email}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label htmlFor="message">{c.message}</label>
        <textarea
          id="message"
          name="message"
          required
          placeholder={c.messagePlaceholder}
          value={form.message}
          onChange={(e) => set('message', e.target.value)}
          aria-invalid={errors.message ? 'true' : undefined}
          aria-describedby={errors.message ? 'message-error' : undefined}
        />
        {errors.message ? (
          <p className="field-error" id="message-error" role="alert">
            {errors.message}
          </p>
        ) : null}
      </div>

      <button type="submit" className="btn btn-primary" disabled={status === 'submitting'}>
        {status === 'submitting' ? c.submitting : c.submit}
      </button>
      <p className="field-hint">{c.mailOnly}</p>
      <p className="field-hint">{c.privacyNote}</p>
    </form>
  )
}
