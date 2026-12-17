// GitHub and local checkouts can use either SHA-1 or SHA-256 object IDs.
export function betaLabel(version: string, commit?: string) {
  const short = commit && /^[0-9a-f]{7,64}$/i.test(commit) ? commit.slice(0, 7) : ""
  return "ベータ版 v" + version.replace("-beta.", "~beta.") + (short ? " · " + short : "")
}
