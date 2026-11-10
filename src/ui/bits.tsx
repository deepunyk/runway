import { Children, Fragment, isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react'

export function Spark({ values, color = 'var(--accent)' }: { values: number[]; color?: string }) {
  if (values.length < 2) return <svg className="spark" />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const w = 100
  const h = 28
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - ((v - min) / span) * (h - 6)}`).join(' ')
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

export function Bar({ value, max = 100, tone }: { value: number; max?: number; tone?: 'good' | 'warn' | 'bad' }) {
  const w = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className={`bar ${tone ?? ''}`}>
      <div style={{ width: `${w}%` }} />
    </div>
  )
}

/** Informational dialogs dock beside the office; decisions retain a blocking backdrop. */
export function Modal({ children, wide, onClose, blocking = !onClose, label }: { children: ReactNode; wide?: boolean; onClose?: () => void; blocking?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) { e.stopPropagation(); onClose() }
      if (blocking && e.key === 'Tab') {
        const nodes = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href], [tabindex="0"]') ?? []).filter(node => node.getClientRects().length > 0)
        if (!nodes?.length) { e.preventDefault(); return }
        const first = nodes[0], last = nodes[nodes.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); previous?.focus() }
  }, [blocking, onClose])
  return (
    <div className={`overlay modal-overlay ${blocking ? 'blocking' : 'docked'}`}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal={blocking || undefined} aria-label={label ?? (blocking ? 'Decision' : 'Information')} className={`modal ${wide ? 'wide' : ''}`}>
        <div className="sheet-handle" aria-hidden="true" />
        {onClose && <button className="btn ghost sheet-close modal-close" onClick={onClose} aria-label="Close">✕</button>}
        {children}
      </div>
    </div>
  )
}

/** Touch and keyboard accessible explanation. */
export function Info({ children, label = 'More information' }: { children: ReactNode; label?: string }) {
  return <details className="info"><summary aria-label={label}>ⓘ</summary><div role="note">{children}</div></details>
}

export function Pager({ page, count, onChange, size = 5 }: { page: number; count: number; onChange: (page: number) => void; size?: number }) {
  const pages = Math.ceil(count / size)
  if (pages <= 1) return null
  return <nav className="pager" aria-label="List pages">
    <button className="btn sm" disabled={page === 0} onClick={() => onChange(page - 1)}>Previous</button>
    <span className="tiny" role="status">{page + 1} / {pages}</span>
    <button className="btn sm" disabled={page >= pages - 1} onClick={() => onChange(page + 1)}>Next →</button>
  </nav>
}

export function Paged({ children, size = 5 }: { children: ReactNode; size?: number }) {
  const [page, setPage] = useState(0)
  const items = Children.toArray(children)
  const current = Math.min(page, Math.max(0, Math.ceil(items.length / size) - 1))
  const pager = <Pager page={current} count={items.length} size={size} onChange={setPage} />
  const list = items.length > 0 && items.every(item => isValidElement(item) && item.type === 'li')
  return <>{items.slice(current * size, current * size + size)}{items.length > size && (list ? <li className="pager-list">{pager}</li> : pager)}</>
}

export function Tabbed({ sections }: { sections: { label: string; content: ReactNode }[] }) {
  const [tab, setTab] = useState('0')
  const id = useId()
  const selected = sections[Number(tab)] ? tab : '0'
  return <div className="compact-sections"><SheetTabs idPrefix={id} value={selected} onChange={setTab} tabs={sections.map((s, i) => ({ id: String(i), label: s.label }))} /><div key={selected} id={`${id}-panel-${selected}`} aria-labelledby={`${id}-tab-${selected}`} className="section-content" role="tabpanel">{sections[Number(selected)]?.content}</div></div>
}

function flatten(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap(child => isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment ? flatten(child.props.children) : [child])
}
function sectionLabel(node: ReactNode): string | undefined {
  if (!isValidElement<{ children?: ReactNode; title?: string; 'aria-label'?: string }>(node)) return undefined
  if (node.props['aria-label']) return node.props['aria-label']
  if (typeof node.props.title === 'string') return node.props.title
  if (node.type === 'h3' || node.type === 'h4') return flatten(node.props.children).filter(x => typeof x === 'string').join('') || undefined
  return flatten(node.props.children).map(sectionLabel).find(Boolean)
}
/** Each independent card gets its own page instead of extending a sheet. */
export function PanelPages({ children }: { children: ReactNode }) {
  const parts = flatten(children)
  return <Tabbed sections={parts.map((content, i) => ({ label: sectionLabel(content) ?? (i === 0 ? 'Overview' : `Details ${i + 1}`), content: isValidElement<{ children?: ReactNode }>(content) && content.type === Fold ? content.props.children : content }))} />
}

export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="kv">
      <span className="k"><span aria-hidden="true">◈ </span>{k}</span>
      <span className="v">{v}</span>
    </div>
  )
}

export function Delta({ value, format, goodUp = true }: { value: number; format: (n: number) => string; goodUp?: boolean }) {
  if (Math.abs(value) < 0.5) return <span className="delta flat">no change</span>
  const good = value > 0 === goodUp
  return <span className={`delta ${good ? 'up' : 'down'}`}>{value > 0 ? '▲' : '▼'} {format(Math.abs(value))}</span>
}

/**
 * A short disclosure for secondary context on every screen size.
 */
export function Fold({ title, meta, open, children }: { title: ReactNode; meta?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" open={open}>
      <summary>
        <span className="fold-title">{title}</span>
        {meta !== undefined && <span className="fold-meta">{meta}</span>}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  )
}

/** A segmented control for switching sections inside a phone sheet. */
export function SheetTabs<T extends string>({ tabs, value, onChange, idPrefix }: {
  idPrefix?: string
  tabs: { id: T; label: ReactNode }[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <div className="sheet-tabs" role="tablist" aria-label="Sections" onKeyDown={(e) => {
      const index = tabs.findIndex(t => t.id === value)
      const next = e.key === 'ArrowRight' ? (index + 1) % tabs.length : e.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1
      if (next >= 0) { e.preventDefault(); onChange(tabs[next].id); (e.currentTarget.children[next] as HTMLElement).focus() }
    }}>
      {tabs.map((t) => (
        <button key={t.id} id={idPrefix ? `${idPrefix}-tab-${t.id}` : undefined} aria-controls={idPrefix ? `${idPrefix}-panel-${t.id}` : undefined} role="tab" tabIndex={value === t.id ? 0 : -1} aria-selected={value === t.id} className={`sheet-tab ${value === t.id ? 'on' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  )
}
