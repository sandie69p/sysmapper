import { useState } from 'react'

interface CodeBlockProps {
  title: string
  language: string
  code: string
}

export function CodeBlock({ title, language, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="code-block">
      <div className="code-block__header">
        <span>
          <span className="code-block__lang">{language}</span> · {title}
        </span>
        <button type="button" className="code-block__copy" onClick={() => void handleCopy()}>
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}
