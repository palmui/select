# Palm UI Select

Framework-independent select algorithms, headless selection controller and asynchronous option loader. No Vue, React or DOM rendering imports. Shared styles cover the existing default and `typeahead` Select views.

`createSelectData(valueOf)` owns request invalidation, debounce, pagination, duplicate IDs and retry. `reset({active,items,loader,delay})` cancels the previous query, including in-flight requests whose providers ignore AbortSignal. Consumers read stable immutable snapshots and subscribe. `loadMore` never overlaps a request; `retry` repeats the failed cursor. An empty page may still have a continuation.

`createSelectController` is a basic headless single/multiple selection state owner. Other exports provide nested field access, selection normalization/toggle-all, disabled-option keyboard traversal, fixed-row virtual window geometry and cycle-safe cascade path indexing. A renderer supplies option markup, keyboard events, focus, accessibility and asynchronous data synchronization. The advanced DOM select and cascade rendering remain a follow-up; the existing Vue view will consume these extracted algorithms.

Import tokens and shared styles before `@palmui/select/styles.css`. Independent npm publication is pending; CI installs pinned core and tokens tarballs.

## Vanilla renderer

`mountSelect(host, options)` creates an accessible combobox/listbox with native form ownership, optional search, multiple selection, group labels, cursor loading/retry, fixed-height virtual rows, and drill-down leaf selection. It supports `setValue`, `update`, `show`, `close`, `focus` and `destroy`. Option labels are text; caller content is not interpreted as HTML. Load `@palmui/styles/index.css` alongside tokens and select CSS. The `typeahead` variant uses a compact, search-input-free list with keyboard prefix matching. Vue-specific scoped slots and richer tag layouts remain adapter-specific. Existing DOM inside the host is not replaced.

Native selection also supports `clearable`, `nullable`, `showSelectAll` (current enabled rows only), `selectAnyLevel`, `appearance`, `size`, `error` and customizable `labels`. Use `update()` for presentation changes without restarting the current query. `native.css` is included in the aggregate stylesheet and is also exported individually. Single selection normalizes an array model to its first value.

`renderOption(option, context)` and `renderSelection(options, context)` accept a string (text only) or a fresh detached Node from the owning document. Callbacks are presentation factories, not stateful component instances: do not return connected nodes or interactive controls, and do not allocate unmanaged external resources. Option accessibility is based on the canonical label. Typeahead mode supports selected-row alignment via `alignItemWithTrigger`, with shared `selectPopupGeometry` for adapter reuse. The geometry is framework-independent and supports viewport offsets and virtualized list measurements.

## Location selection algorithms

`countrySearchKeywords()` and `searchCountryOptions()` search localized country metadata, English region names, ISO codes and calling-code prefixes. The caller supplies country data (e.g. `phoneCountries()` from `@palmui/forms`); Select does not depend on telephone metadata or Vue. The time-zone functions canonicalize IANA aliases, skip unsupported IDs, deduplicate by canonical identity, compute offsets and localized time for an explicit timestamp, and group or filter rows. `parseTimeZoneOffset()` and `formatTimeZoneOffset()` preserve historical offsets with seconds. The source depends on the runtime ICU/IANA database; old engines use a limited zone-list fallback. Shared styles are exported as `@palmui/select/location-select.css`.

The native Select also accepts `search(query, rows)` for synchronous alias matching and custom ranking. Return existing rows from the supplied array; duplicate and foreign records are discarded. `searchAsync` takes precedence. Updating the synchronous search callback recomputes visible rows without restarting a remote request.

### Native location selectors

`mountCountrySelect(host, {countries, modelValue, ...options})` accepts country metadata (`code`, `name`, `callingCode`) without a dependency on the Forms package. Pass `phoneCountries(locale)` from `@palmui/forms/phone` when full calling-code metadata is desired. It uses Unicode flags by default; supply a fresh detached flag node via `renderFlag(code, document)` for consistent SVG/CSS flags. `mountTimeZoneSelect(host, options)` lazily prepares IANA entries on open and optionally refreshes local times each minute while open. Device-zone suggestions use actual zone IDs, not sentinel values. Both return `controller`, `setValue`, `show`, `close`, `focus`, `destroy`. Options are fixed at mount time; destroy and remount to change them. Locale names and offsets depend on the platform Intl database.

Native Select uses the same explicit field-size tokens as the framework adapter; omitting size inherits ambient density. The default trigger draws SVG chevron/clear/search icons, with clear preceding the chevron in logical order.

`renderPrefix` is an optional presentation callback with the same detached-content contract as `renderSelection`. It runs for default Select even when the selection is empty; it is hidden for typeahead Select. Location selectors use it to keep their flag/time-zone prefix visible with the placeholder. A caller-supplied detached `img` from `renderFlag` is used directly as decorative content with the shared flag class; other nodes keep the clipped flag frame.
