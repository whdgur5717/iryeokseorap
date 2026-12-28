import targets from './targets.json' with { type: 'json' }

export const platforms = [
  { name: 'macOS', arch: 'arm64', chip: 'Apple Silicon', config: targets.mac },
  { name: 'Windows', arch: 'x64', chip: 'x64', config: targets.win },
].map(({ config, ...platform }) => ({
  ...platform,
  files: config.target.map((target) =>
    config.artifactName
      .replace('${arch}', platform.arch)
      .replace('${ext}', target === 'nsis' ? 'exe' : target),
  ),
}))
