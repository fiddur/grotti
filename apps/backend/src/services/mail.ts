import nodemailer from 'nodemailer'

export interface MailServer {
  host: string
  port: number
  user: string | null
  password: string | null
  sender: string
}

export interface Mail {
  to: string
  subject: string
  text: string
}

export type SendMail = (server: MailServer, mail: Mail) => Promise<void>

const PATIENCE = 10_000

const TLS_FROM_THE_START = 465

export const sendBySmtp: SendMail = async ({ host, port, user, password, sender }, mail) => {
  const mailer = nodemailer.createTransport({
    host,
    port,
    secure: port === TLS_FROM_THE_START,
    requireTLS: user !== null,
    connectionTimeout: PATIENCE,
    greetingTimeout: PATIENCE,
    socketTimeout: PATIENCE,
    ...(user === null ? {} : { auth: { user, pass: password ?? '' } }),
  })

  try {
    await mailer.sendMail({ from: sender, ...mail })
  } finally {
    mailer.close()
  }
}
