import pkg from '../package.json' with { type: 'json' }

export const platforms = Object.entries(pkg.build).flatMap(([os, config]) => {
  if (typeof config !== 'object' || !('target' in config)) return []

  return [...new Set(config.target.flatMap(({ arch }) => arch))].map((arch) => ({
    name: { mac: 'macOS', win: 'Windows' }[os] ?? os,
    arch,
    files: config.target
      .filter((target) => target.arch.includes(arch))
      .map(({ target }) =>
        config.artifactName
          .replace('${arch}', arch)
          .replace('${ext}', target === 'nsis' ? 'exe' : target),
      ),
  }))
})
