import katex from 'katex'

interface MathBlockProps {
  tex: string
  display?: boolean
}

export function MathBlock({ tex, display = true }: MathBlockProps) {
  const html = katex.renderToString(tex, {
    displayMode: display,
    throwOnError: false,
  })
  return display ? (
    <div className="math-box" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  )
}
