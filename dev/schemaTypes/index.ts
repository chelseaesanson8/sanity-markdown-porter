import {defineArrayMember, defineField, defineType} from 'sanity'

const category = defineType({
  name: 'category',
  title: 'Category',
  type: 'document',
  fields: [defineField({name: 'title', type: 'string'})],
})

const author = defineType({
  name: 'author',
  title: 'Author',
  type: 'document',
  fields: [defineField({name: 'name', type: 'string'})],
})

const blockContent = defineType({
  name: 'blockContent',
  title: 'Rich text',
  type: 'array',
  of: [
    defineArrayMember({type: 'block'}),
    defineArrayMember({
      type: 'image',
      options: {hotspot: true},
      fields: [defineField({name: 'alt', title: 'Alt text', type: 'string'})],
    }),
    defineArrayMember({
      name: 'codeBlock',
      title: 'Code',
      type: 'object',
      fields: [
        defineField({name: 'language', type: 'string'}),
        defineField({name: 'code', type: 'text'}),
      ],
      preview: {select: {title: 'code', subtitle: 'language'}},
    }),
  ],
})

/** The usual blog post, with every field kind the importer can fill. */
const post = defineType({
  name: 'post',
  title: 'Post',
  type: 'document',
  fields: [
    defineField({name: 'title', type: 'string', validation: (rule) => rule.required()}),
    defineField({
      name: 'slug',
      type: 'slug',
      options: {source: 'title'},
      validation: (rule) => rule.required(),
    }),
    defineField({name: 'publishedAt', title: 'Published at', type: 'datetime'}),
    defineField({name: 'author', type: 'reference', to: [{type: 'author'}]}),
    defineField({
      name: 'categories',
      type: 'array',
      of: [{type: 'reference', to: [{type: 'category'}]}],
    }),
    defineField({name: 'excerpt', type: 'text', rows: 3}),
    defineField({name: 'mainImage', title: 'Main image', type: 'image', options: {hotspot: true}}),
    defineField({name: 'body', type: 'blockContent'}),
  ],
})

/** The same idea with other names and a much narrower body. */
const article = defineType({
  name: 'article',
  title: 'Article',
  type: 'document',
  fields: [
    defineField({name: 'heading', type: 'string'}),
    defineField({name: 'permalink', type: 'slug', options: {source: 'heading'}}),
    defineField({name: 'date', type: 'date'}),
    defineField({name: 'summary', type: 'string'}),
    defineField({name: 'topics', type: 'array', of: [{type: 'string'}]}),
    defineField({
      name: 'content',
      type: 'array',
      of: [defineArrayMember({type: 'block', styles: [{title: 'Normal', value: 'normal'}]})],
    }),
  ],
})

const note = defineType({
  name: 'note',
  title: 'Note',
  type: 'document',
  fields: [defineField({name: 'name', type: 'string'}), defineField({name: 'text', type: 'text'})],
})

export const schemaTypes = [post, article, note, category, author, blockContent]
