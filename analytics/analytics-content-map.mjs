import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

export function makeContentMap(exercises) {
  return Object.fromEntries(
    exercises
      .filter(({ id, name_zh }) => Boolean(id && name_zh))
      .map(({ id, name_zh }) => [id, name_zh]),
  )
}

export async function writeContentMap(
  source = resolve(HERE, '../exercise-wiki/src/data/exercises.json'),
  target = resolve(HERE, 'analytics-content-map.json'),
) {
  const exercises = JSON.parse(await readFile(source, 'utf8'))
  const map = makeContentMap(exercises)

  await writeFile(target, `${JSON.stringify(map, null, 2)}\n`)
  return Object.keys(map).length
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const count = await writeContentMap()
  console.log(`Wrote ${count} exercise titles.`)
}
