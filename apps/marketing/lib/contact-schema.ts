import { z } from 'zod'

/** Shared by the browser form and the server route. Never trusts extra fields. */
export const ContactSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.email().max(254),
    message: z.string().trim().min(10).max(4000),
    company: z.string().max(0),
    locale: z.union([z.literal('fr'), z.literal('ar'), z.literal('en')]),
  })
  .strict()

export type ContactPayload = z.infer<typeof ContactSchema>
