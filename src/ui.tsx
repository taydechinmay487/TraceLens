import { useEffect, useRef, type ReactNode } from 'react'
import {
  Newspaper,
  Globe,
  X,
  Image as ImageIcon,
  FileText,
  Clapperboard,
  MessageSquareText,
  ArrowUpRight,
  ChevronRight,
  Flag,
} from 'lucide-react'
import {
  FaXTwitter,
  FaRedditAlien,
  FaFacebookF,
  FaYoutube,
  FaBluesky,
  FaHackerNews,
  FaInstagram,
  FaTiktok,
  FaMastodon,
} from 'react-icons/fa6'
import { FaTelegramPlane } from 'react-icons/fa'
import { colors, stamp, type Platform, type Source } from './model'

export const marks = {
  X: FaXTwitter,
  Reddit: FaRedditAlien,
  Telegram: FaTelegramPlane,
  Facebook: FaFacebookF,
  YouTube: FaYoutube,
  News: Newspaper,
  Web: Globe,
  Bluesky: FaBluesky,
  'Hacker News': FaHackerNews,
  Instagram: FaInstagram,
  TikTok: FaTiktok,
  Mastodon: FaMastodon,
}
export const types = {
  Image: ImageIcon,
  Video: Clapperboard,
  Article: FileText,
  Post: MessageSquareText,
}
export function Brand({ platform, size = 30 }: { platform: Platform; size?: number }) {
  const Mark = marks[platform]
  return (
    <span className="brand" style={{ backgroundColor: colors[platform], width: size, height: size }}>
      <Mark size={size * 0.57} />
    </span>
  )
}
export function Modal({
  title,
  children,
  close,
  wide = false,
  small = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
  small?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    const prior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      d.close()
      document.body.style.overflow = prior
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className={'modal ' + (wide ? 'wide' : small ? 'small' : '')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      aria-label={title}
    >
      <div className="modal-body">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon soft" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Row({
  s,
  open,
  origin = false,
}: {
  s: Source
  open: (s: Source) => void
  origin?: boolean
}) {
  return (
    <button className="result" onClick={() => open(s)}>
      <Brand platform={s.platform} size={34} />
      <span className="stretch">
        <strong>
          {s.author} {origin && <Flag size={13} />}
        </strong>
        <small>
          {stamp(s.time)}
          {s.via === 'Example' ? ' · Demo data' : ''}
        </small>
        <span className="truncate">{s.text}</span>
      </span>
      <ChevronRight size={16} />
    </button>
  )
}
export function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="textlink" href={href} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight size={14} />
    </a>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
