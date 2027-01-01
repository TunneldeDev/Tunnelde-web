// Registry identity and permissions are checked by verifySnapshot. Only the
// fields displayed by the desktop components need to cross into the iframe.
const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && !!value.trim();
const strings = (value) => Array.isArray(value) && value.every(text);
const mapping = (value, valid) => record(value) && Object.values(value).every(valid);
const optional = (value) => value === undefined || text(value);

export function capabilities(manifest) {
  const lists = (key, valid) => {
    const list = manifest[key] ?? [];
    if (!Array.isArray(list) || !list.every((v) => record(v) && text(v.id) && valid(v)))
      throw new Error('Invalid preview data for ' + manifest.id + '.' + key);
    return list;
  };
  const titled = (item) => text(item.title);
  const provider = (item) => text(item.name) && text(item.renderer) && strings(item.extensions);
  const icon = (item) =>
    record(item) && text(item.symbol) && optional(item.color) && optional(item.label);
  const theme = (item) =>
    text(item.name) &&
    mapping(item.icons, icon) &&
    mapping(item.extensions ?? {}, text) &&
    mapping(item.fileNames ?? {}, text) &&
    optional(item.defaultIcon);
  return {
    permissions: manifest.permissions,
    commands: lists('commands', titled).map(({ id, title }) => ({ id, title })),
    views: lists('views', titled).map(({ id, title, location, icon, kind, provider }) => ({
      id,
      title,
      location,
      icon,
      kind,
      provider,
    })),
    filePreviews: lists('filePreviews', provider).map(({ id, name, renderer, extensions }) => ({
      id,
      name,
      renderer,
      extensions,
    })),
    fileIconThemes: lists('fileIconThemes', theme).map(
      ({ id, name, icons, extensions, fileNames, defaultIcon }) => ({
        id,
        name,
        icons,
        extensions,
        fileNames,
        defaultIcon,
      }),
    ),
  };
}
