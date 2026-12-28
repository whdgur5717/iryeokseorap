import { NapiCli } from '@napi-rs/cli'

const { task } = await new NapiCli().build({
  manifestPath: 'crates/node_binding/Cargo.toml',
  package: 'node_binding',
  outputDir: 'native',
  dts: 'workspace.node.d.ts',
  release: process.argv.includes('--release'),
  cargoOptions: ['--locked'],
})

await task
