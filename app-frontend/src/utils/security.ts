export function roundSecurity(sec: number): number {
  if (sec > 0 && sec < 0.05) return 0.1
  return Math.round(sec * 10) / 10
}

export function getSecColor(secStatus: number): string {
  const sec = roundSecurity(secStatus)
  if (sec >= 1.0) return '#2C75E1'
  if (sec >= 0.9) return '#399AEB'
  if (sec >= 0.8) return '#4ECEF8'
  if (sec >= 0.7) return '#60DBA3'
  if (sec >= 0.6) return '#71E754'
  if (sec >= 0.5) return '#F5FF83'
  if (sec >= 0.4) return '#DC6C06'
  if (sec >= 0.3) return '#CE440F'
  if (sec >= 0.2) return '#BB1116'
  if (sec >= 0.1) return '#731F1F'
  return '#8D3163'
}
