import { useEffect, useMemo, useRef, useState } from 'react'
import './DarkDropdown.css'

export interface DarkDropdownOption {
  value: string
  label: string
  group?: string
}

interface DarkDropdownProps {
  value: string
  options: DarkDropdownOption[]
  onChange: (value: string) => void
  ariaLabel?: string
}

export function DarkDropdown({ value, options, onChange, ariaLabel }: DarkDropdownProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const selectedLabel = useMemo(() => {
    return options.find((o) => o.value === value)?.label ?? options[0]?.label ?? ''
  }, [options, value])

  const groups = useMemo(() => {
    const map = new Map<string, DarkDropdownOption[]>()
    for (const opt of options) {
      const key = opt.group ?? ''
      const list = map.get(key)
      if (list) list.push(opt)
      else map.set(key, [opt])
    }
    return Array.from(map.entries())
  }, [options])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div
      ref={containerRef}
      className="dark-dropdown"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="dark-dropdown__trigger"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="dark-dropdown__label">{selectedLabel}</span>
        <svg
          className={`dark-dropdown__chevron${open ? ' dark-dropdown__chevron--open' : ''}`}
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 4.5L6 7.5L9 4.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div className="dark-dropdown__menu" role="listbox">
          {groups.map(([groupName, items]) => (
            <div key={groupName || '__default'} className="dark-dropdown__group">
              {groupName && <div className="dark-dropdown__group-label">{groupName}</div>}
              {items.map((item) => {
                const isSelected = item.value === value
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`dark-dropdown__item${isSelected ? ' dark-dropdown__item--selected' : ''}`}
                    onClick={() => {
                      onChange(item.value)
                      setOpen(false)
                    }}
                  >
                    <span>{item.label}</span>
                    {isSelected && <span className="dark-dropdown__check">✓</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
