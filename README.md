# Palm UI Select

Native Select, CountrySelect and TimeZoneSelect controls with single/multiple selection, search, cascading options, async loading and virtual rows. Headless selection and data controllers can be used independently.

## Setup

Source-package documentation for 0.1.0; registry availability is not assumed. Obtain compatible source-built archives of core, tokens, styles, select; the [gallery bootstrap](https://github.com/palmui/palmui.github.io/blob/main/scripts/bootstrap.mjs) records a pinned dependency set and packaging order. Install the matching archives in the consumer application. For styled DOM controls, import:

```ts
import '@palmui/tokens/palm.css';
import '@palmui/styles/index.css';
import '@palmui/select/styles.css';
```

## Usage

In a browser application with a connected `<div id="country"></div>`:

```ts
import { mountSelect } from '@palmui/select';

const select = mountSelect(document.querySelector<HTMLElement>('#country')!, {
  label: 'Country', searchable: true, clearable: true,
  options: [{ value: 'se', label: 'Sweden' }, { value: 'fi', label: 'Finland' }],
  modelValue: 'se', onChange: console.log,
});
// On teardown: select.destroy();
```

## Headless API overview

`createSelectData(valueOf)` owns request invalidation, debounce, pagination, duplicate IDs and retry. `reset({active,items,loader,delay})` cancels the previous query, including in-flight requests whose providers ignore AbortSignal. Consumers read stable immutable snapshots and subscribe. `loadMore` never overlaps a request; `retry` repeats the failed cursor. An empty page may still have a continuation. If the new source's synchronous value accessor throws during reset, the previous request, snapshot and retry cursor remain intact; the exception propagates to the caller.

`createSelectController` owns single/multiple selection. Other exports provide nested lookup, selection normalization/toggle-all, disabled-option traversal, virtual window geometry and cascade path indexing. A headless consumer owns its rendering and focus. Cascade indexing accepts shared subtrees, rejects cycles, preserves first-occurrence key order and resolves each key to its last occurrence. The lazy index visits each distinct node and edge a bounded number of times; materializing a path costs its depth.

## Native API overview

`mountSelect(host, options)` creates an accessible combobox/listbox with native form ownership, optional search, multiple selection, group labels, cursor loading/retry, fixed-height virtual rows, and drill-down leaf selection. It supports `setValue`, `update`, `show`, `close`, `focus` and `destroy`. Option labels are text; caller content is not interpreted as HTML. Load `@palmui/styles/index.css` alongside tokens and select CSS. The `typeahead` variant uses a compact, search-input-free list with keyboard prefix matching. Vue-specific scoped slots and richer tag layouts remain adapter-specific. Existing DOM inside the host is not replaced. Long option labels wrap in ordinary lists. Fixed-height virtual lists scroll horizontally if necessary; Left/Right pans the list while the search caret is at its corresponding edge.

Selection also supports `clearable`, `nullable`, `showSelectAll` (current enabled rows only), `selectAnyLevel`, `appearance`, `size`, `error` and customizable `labels`. Use `update()` for presentation changes without restarting the current query. `native.css` is included in the aggregate stylesheet and is also exported individually. Single selection normalizes an array model to its first value.

`renderOption(option, context)` and `renderSelection(options, context)` accept a string (text only) or a fresh detached Node from the owning document. Callbacks are presentation factories, not stateful component instances: do not return connected nodes or interactive controls, and do not allocate unmanaged external resources. Option accessibility is based on the canonical label. Typeahead mode supports selected-row alignment via `alignItemWithTrigger`, with shared `selectPopupGeometry` for adapter reuse. The geometry is framework-independent, implemented in Core and re-exported under the existing Select API; it supports viewport offsets and virtualized list measurements.

### Location algorithms

`countrySearchKeywords()` and `searchCountryOptions()` search localized country metadata, English region names, ISO codes and calling-code prefixes. The caller supplies country data (e.g. `phoneCountries()` from `@palmui/forms`); Select does not depend on telephone metadata or Vue. The time-zone functions canonicalize IANA aliases, skip unsupported IDs, deduplicate by canonical identity, compute offsets and localized time for an explicit timestamp, and group or filter rows. `parseTimeZoneOffset()` and `formatTimeZoneOffset()` preserve historical offsets with seconds. The source depends on the runtime ICU/IANA database; old engines use a limited zone-list fallback. Shared styles are exported as `@palmui/select/location-select.css`.

The native Select also accepts `search(query, rows)` for synchronous alias matching and custom ranking. Return existing rows from the supplied array; duplicate and foreign records are discarded. `searchAsync` takes precedence. Updating the synchronous search callback recomputes visible rows without restarting a remote request.

### Native location selectors

`mountCountrySelect(host, {countries, modelValue, ...options})` accepts country metadata (`code`, `name`, `callingCode`) without a dependency on the Forms package. Pass `phoneCountries(locale)` from `@palmui/forms/phone` when full calling-code metadata is desired. It uses Unicode flags by default; supply a fresh detached flag node via `renderFlag(code, document)` for consistent SVG/CSS flags. `mountTimeZoneSelect(host, options)` lazily prepares IANA entries on open and optionally refreshes local times each minute while open. Device-zone suggestions use actual zone IDs, not sentinel values. Both return `controller`, `setValue`, `show`, `close`, `focus`, `destroy`. Options are fixed at mount time; destroy and remount to change them. Locale names and offsets depend on the platform Intl database.

`renderPrefix` is an optional presentation callback with the same detached-content contract as `renderSelection`. It runs for default Select even when the selection is empty; it is hidden for typeahead Select. Prefix content is decorative by default (`aria-hidden`); set `prefixAriaHidden: false` only when it contains meaningful text not already exposed by `renderSelection`. Country code, calling-code and time-zone offset prefixes use this opt-in; their fallback icons remain decorative. Location selectors use it to keep their flag/time-zone prefix visible with the placeholder. A caller-supplied detached `img` from `renderFlag` is used directly as decorative content with the shared flag class; other nodes keep the clipped flag frame.

## Component guides

[select](https://github.com/palmui/palmui.github.io/blob/main/docs/components/select.md) · [typeahead select](https://github.com/palmui/palmui.github.io/blob/main/docs/components/typeahead-select.md) · [country select](https://github.com/palmui/palmui.github.io/blob/main/docs/components/country-select.md) · [time zone select](https://github.com/palmui/palmui.github.io/blob/main/docs/components/time-zone-select.md). [Vue adapter](https://github.com/palmui/vue/tree/main/packages/select). The gallery uses pinned dependencies; its examples are not a complete reference for every source revision.

MIT — [license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md).
