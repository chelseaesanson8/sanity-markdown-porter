<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-for-dark.svg">
  <img alt="Markdown Porter" src="assets/logo-for-light.svg" width="420">
</picture>

# sanity-markdown-porter

Most content teams don't write in Sanity. They write in Notion, in Obsidian, or wherever their thinking happens, and then someone copies it over, field by field.

Markdown Porter is the step in between. Drop in a `.md` file, pick a document type, review how every part of the file maps to your schema, and import it as a structured document. Nothing is dropped silently: anything that can't be imported, or that changes on the way in, is listed before the document exists.

> **Work in progress.** Not on npm yet. See [Before the first release](#before-the-first-release).

## How it works

1. **Upload.** Drop a `.md` file, or choose one. Files with mistakes in them get a message that says what is wrong and on which line.
2. **Preview.** Read the frontmatter and the body as they were understood. Nothing has been imported.
3. **Map.** Pick the document type and correct the mapping. Rows that need a decision are amber.
4. **Confirm.** See the document as it will be created, with a list of what is left out or changed. Then create a draft, or publish.

## Installation

Needs Sanity Studio v5 or v6.

```sh
npm install sanity-markdown-porter
```

## Usage

Add it to `plugins` in `sanity.config.ts` (or `.js`). A **Markdown Porter** tool appears in the Studio navigation.

```ts
import {defineConfig} from 'sanity'
import {markdownPorter} from 'sanity-markdown-porter'

export default defineConfig({
  // ...
  plugins: [markdownPorter()],
})
```

## Options

All of them are optional.

```ts
markdownPorter({
  documentTypes: ['post', 'caseStudy'],
  bodyField: {post: 'content'},
  aliases: {written: 'publishedAt', topics: ['categories', 'tags']},
  defaultAction: 'draft',
})
```

| Option          | Type                                 | Default    | What it does                                                                                                               |
| --------------- | ------------------------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| `documentTypes` | `string[]`                           | every type | The document types editors can import into, by schema name.                                                                |
| `bodyField`     | `Record<string, string>`             | best match | Which field receives the markdown body, per document type.                                                                 |
| `aliases`       | `Record<string, string \| string[]>` | none       | Extra frontmatter names for your fields. Checked before the built-in ones. With a list, the first field that fits is used. |
| `defaultAction` | `'draft' \| 'publish'`               | `'draft'`  | Which button is highlighted on the mapping screen.                                                                         |

## What gets mapped

Frontmatter is matched to fields by exact name, then by common synonyms (`date` and `publishedAt`, `tags` and `categories`, `description` and `excerpt`), then by close spelling. A match only counts if the value fits the type of the field. Close spellings are marked for the editor to check.

- **Text, numbers, booleans, URLs, emails and lists of choices** are checked against the field.
- **Dates** can be written many ways. One that could mean two days, such as `03/04/2026`, is never guessed. A date without a time is stored as noon UTC in `datetime` fields, so the day is the same almost everywhere.
- **References** are looked up by title, name or slug. Names that don't exist are reported, not created.
- **Slugs** are made from the title until the editor types one, with a warning when another document already uses it.
- **Titles** come from the first heading when the frontmatter has none.
- **Images** on the web are fetched and uploaded to your dataset. Local images ask for the file. If a site does not allow its images to be copied (CORS), the editor is told and can upload the image instead.

### The body

The type of the field decides how the body is stored:

| Field               | Result                                      |
| ------------------- | ------------------------------------------- |
| Portable Text array | Converted to rich text                      |
| `text`              | The markdown as it is, with images as links |
| `string`            | Plain text on one line                      |

Headings, nested lists, links, quotes, images, code blocks, tables, dividers and nested formatting are converted to whatever your Portable Text field accepts. When the field has no matching type, the text is kept in the closest form and the change is listed. Code blocks need an object type with a `code` field, such as `@sanity/code-input`. Tables need the shape of `@sanity/table`.

Notion and Obsidian additions are handled too: callouts, `[[wiki links]]`, `![[image embeds]]`, `==highlights==`, comments and footnotes.

### Not supported yet

- TOML and JSON frontmatter. Files that use them get a clear message.
- Grouped frontmatter values, such as `seo: {title: ...}`, and fields inside objects.
- Notion page properties exported as plain lines under the title. They stay in the body, with a notice.

## Next

1. **A pending review queue**, so one person can bring files in and another can approve them.
2. Importing many files at once.
3. Merging into documents that already exist.
4. TOML and JSON frontmatter.

### Before the first release

- Decide on the package name. Sanity asks plugins to start with `sanity-plugin-`, and that check is turned off in `package.json` for now.
- Try it against a real Sanity project. So far it has been tested in a real Studio with a local stand-in for the Sanity API.

## Develop and test

```sh
npm install
npm test           # Logic, against 22 sample files in samples/
npm run lint
npm run typecheck
npm run build
```

There is a test Studio in `dev/`. It talks to a small in-memory stand-in for the Sanity API, so it needs no project and no sign-in, and can never touch real content:

```sh
npm run dev:api     # In one terminal
npm run dev:studio  # In another, then open http://localhost:3344
```

`npm run test:e2e` runs the whole import in that Studio, in a real browser. It needs Playwright's Chromium once: `npx playwright install chromium --no-shell`.

To try the plugin in your own Studio, see [Testing a plugin in Sanity Studio](https://github.com/sanity-io/plugin-kit#testing-a-plugin-in-sanity-studio). If the Studio shows an old version, delete `node_modules/.vite` and start it with `--force`.

## License

[MIT](LICENSE) © Chelsea Sanson
