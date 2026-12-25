import {createSchema, defineArrayMember, defineField, defineType} from 'sanity'

import type {DocumentTypeInfo} from '../types'
import {describeSchema, type SchemaLike} from './describeSchema'

/** Compiled by Sanity itself, so the tests read the same shapes a Studio does. */
export const schema = createSchema({
  name: 'test',
  types: [
    defineType({name: 'category', type: 'document', fields: [{name: 'title', type: 'string'}]}),
    defineType({
      name: 'blockContent',
      type: 'array',
      of: [
        defineArrayMember({type: 'block'}),
        defineArrayMember({
          type: 'image',
          fields: [
            {name: 'alt', type: 'string'},
            {name: 'caption', type: 'string'},
          ],
        }),
        defineArrayMember({
          name: 'code',
          type: 'object',
          fields: [
            {name: 'language', type: 'string'},
            {name: 'code', type: 'text'},
          ],
        }),
        defineArrayMember({
          name: 'divider',
          type: 'object',
          fields: [{name: 'style', type: 'string'}],
        }),
        defineArrayMember({
          name: 'table',
          type: 'object',
          fields: [
            {
              name: 'rows',
              type: 'array',
              of: [
                {
                  name: 'tableRow',
                  type: 'object',
                  fields: [{name: 'cells', type: 'array', of: [{type: 'string'}]}],
                },
              ],
            },
          ],
        }),
      ],
    }),
    defineType({
      name: 'post',
      title: 'Post',
      type: 'document',
      fields: [
        defineField({name: 'title', type: 'string'}),
        defineField({name: 'slug', type: 'slug', options: {source: 'title', maxLength: 40}}),
        defineField({name: 'publishedAt', type: 'datetime'}),
        defineField({name: 'excerpt', type: 'text'}),
        defineField({name: 'mainImage', type: 'image'}),
        defineField({
          name: 'categories',
          type: 'array',
          of: [{type: 'reference', to: [{type: 'category'}]}],
        }),
        defineField({name: 'featured', type: 'boolean'}),
        defineField({name: 'internalNote', type: 'string', hidden: true}),
        defineField({name: 'body', type: 'blockContent'}),
      ],
    }),
    // Different names, a narrow body field, and a plain list of tags.
    defineType({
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
          name: 'status',
          type: 'string',
          options: {list: [{title: 'In review', value: 'review'}, 'draft']},
        }),
        defineField({
          name: 'content',
          type: 'array',
          of: [
            {
              type: 'block',
              styles: [
                {title: 'Normal', value: 'normal'},
                {title: 'H2', value: 'h2'},
              ],
              lists: [{title: 'Bullet', value: 'bullet'}],
              marks: {decorators: [{title: 'Strong', value: 'strong'}], annotations: []},
            },
          ],
        }),
      ],
    }),
    defineType({
      name: 'note',
      type: 'document',
      fields: [
        defineField({name: 'name', type: 'string'}),
        defineField({name: 'text', type: 'text'}),
      ],
    }),
  ],
}) as unknown as SchemaLike

export function typeNamed(name: string): DocumentTypeInfo {
  const [type] = describeSchema(schema, [name])
  if (!type) throw new Error(`No type ${name}`)
  return type
}
