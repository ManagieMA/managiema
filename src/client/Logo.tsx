export function Logo({ size = 19 }: { size?: number }) {
  return (
    <span className="logo" style={{ fontSize: size }}>
      managie
      <span className="logo-tld">.ma</span>
    </span>
  )
}
