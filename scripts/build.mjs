/** Verify against Harness sources, then emit this package's Host and browser artifacts. */
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, symlinkSync, lstatSync, unlinkSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const checkout = process.env.DSH_CHECKOUT
if (!checkout || !isAbsolute(checkout) || !existsSync(join(checkout, 'tsconfig.base.json'))) throw new Error('DSH_CHECKOUT must select an absolute Harness source checkout')
if (lstatSync(join(root, 'node_modules'), { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Use an owned node_modules directory with dependency leaf links')
const compiler = join(root, 'node_modules/typescript/bin/tsc')
const ts = await import(compiler.replace('/bin/tsc', '/lib/typescript.js'))
const parsed = ts.default.readConfigFile(join(checkout, 'tsconfig.base.json'), ts.default.sys.readFile)
if (parsed.error) throw new Error('Cannot read Harness source path configuration')
const paths = Object.fromEntries(Object.entries(parsed.config.compilerOptions.paths).map(([key, values]) => [key, values.map(value => resolve(checkout, value))]))
const output = join(root, '.client-build')
mkdirSync(output, { recursive: true })
// Runtime dependencies stay external; source path aliases are the type authority.
for (const directory of [join(checkout, 'vendor'), join(checkout, 'packages')]) {
  for (const row of readdirSync(directory, { withFileTypes: true })) {
    const group = join(directory, row.name)
    const candidates = directory.endsWith('vendor') ? [group] : row.isDirectory() ? readdirSync(group).map(name => join(group, name)) : []
    for (const candidate of candidates) {
      const manifest = join(candidate, 'package.json')
      if (!existsSync(manifest)) continue
      const name = JSON.parse(readFileSync(manifest, 'utf8')).name
      if (!name?.startsWith('@deepseek-ai/')) continue
      const link = join(root, 'node_modules', name)
      mkdirSync(join(root, 'node_modules/@deepseek-ai'), { recursive: true })
      const entry = lstatSync(link, { throwIfNoEntry: false })
      if (entry && !entry.isSymbolicLink()) throw new Error(`Refusing to replace installed dependency: ${link}`)
      if (entry) unlinkSync(link)
      symlinkSync(candidate, link, 'dir')
    }
  }
}
for (const name of ['react', 'react-dom']) {
  const link = join(root, 'node_modules', name)
  if (!existsSync(link)) symlinkSync(join(checkout, 'packages/client/ui-primitives/node_modules', name), link, 'dir')
}
function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
for (const face of ['host', 'client']) {
  const config = {
    compilerOptions: {
      ...parsed.config.compilerOptions, composite: false, incremental: false,
      noEmit: true, paths, jsx: 'react-jsx',
      lib: face === 'client' ? ['ES2024', 'DOM', 'DOM.Iterable', 'ESNext.Disposable'] : ['ES2024'],
      types: face === 'client' ? ['react', 'react-dom', 'node'] : ['node'],
    },
    include: [join(root, face === 'client' ? 'src/client/**/*' : 'src/*.ts')],
  }
  const path = join(output, `${face}.json`)
  writeFileSync(path, JSON.stringify(config, null, 2) + '\n')
  const project = ts.default.parseJsonConfigFileContent(config, ts.default.sys, output)
  const program = ts.default.createProgram(project.fileNames, project.options)
  // Dependencies own separate compiler programs; validate this package against their source exports.
  const files = program.getSourceFiles().filter(file => file.fileName.startsWith(join(root, 'src') + '/'))
  const diagnostics = [...project.errors, ...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics(), ...files.flatMap(file => [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)])]
  if (diagnostics.length) {
    console.error(ts.default.formatDiagnosticsWithColorAndContext(diagnostics, { getCurrentDirectory: () => root, getCanonicalFileName: name => name, getNewLine: () => '\n' }))
    process.exit(1)
  }
  console.log(`${face}: source imports checked`)
}
if (process.argv.includes('--check')) process.exit(0)
// The full source check above owns typing; this emit stays scoped to package files.
run([compiler, '-p', join(root, 'tsconfig.json'), '--noCheck'])
const declarations = { compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', jsx: 'react-jsx', declaration: true, emitDeclarationOnly: true, noCheck: true, rootDir: join(root, 'src/client'), outDir: join(root, 'lib/types/client'), allowImportingTsExtensions: true }, include: [join(root, 'src/client/**/*')] }
const declarationPath = join(output, 'declarations.json')
writeFileSync(declarationPath, JSON.stringify(declarations, null, 2) + '\n')
run([compiler, '-p', declarationPath])
run([join(root, 'node_modules/tsdown/dist/run.mjs')])
