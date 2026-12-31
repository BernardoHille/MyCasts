import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
const project = await read('package.json')
const packages = [...Object.keys(project.dependencies), 'tailwindcss'].sort()
const sections = [
  'MyCasts · Licenças e avisos das dependências diretas do aplicativo',
  'Cada pacote conserva os termos de distribuição de seus autores. Os textos abaixo estão no idioma original.',
]
for (const name of packages) {
  const root = join('node_modules', name)
  const pkg = await read(join(root, 'package.json'))
  const files = (await readdir(root))
    .filter((file) => /^(licen[cs]e|notice)(\.(txt|md))?$/i.test(file))
    .sort()
  if (!files.length) throw Error('Licença ausente para ' + name)
  sections.push('─'.repeat(72) + '\n' + name + ' ' + pkg.version + ' · ' + pkg.license)
  for (const file of files)
    sections.push((await readFile(join(root, file), 'utf8')).replaceAll('\r\n', '\n').trim())
}
await writeFile('public/licencas.txt', sections.join('\n\n') + '\n')
