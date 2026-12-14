type Input = Record<string, unknown>

function matches(row: Input, query: Input) {
  return Object.entries(query).every(([key, value]) => {
    if (key.startsWith('$'))
      return true
    if (value && typeof value === 'object' && '$in' in value && Array.isArray(value.$in))
      return value.$in.includes(row[key])
    return row[key] === value
  })
}

export function entities(rows: Input[], query: Input) {
  const offset = Number(query.$offset ?? 0)
  return rows.filter(row => matches(row, query)).slice(offset, offset + Number(query.$limit ?? rows.length))
}
