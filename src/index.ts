import { z } from 'zod/v4'
import * as tailwindcss from 'tailwindcss'
import themeCSS from 'tailwindcss/theme.css?raw'
import preflightCSS from 'tailwindcss/preflight.css?raw'
import utilitiesCSS from 'tailwindcss/utilities.css?raw'
import typographyPlugin from '@tailwindcss/typography'
import tailwindConfig from './tailwind.config.js'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,HEAD,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}

const requestSchema = z.object({
  classes: z.array(z.string()).nonempty(),
  theme: z.string().optional().default(''),
  include: z.array(z.enum(['preflight', 'typography'])).optional().default([]),
  prefix: z.string().regex(/^[a-z]+$/, 'Prefix must be lowercase ASCII letters (a-z) only').optional(),
})

type CompileRequest = z.infer<typeof requestSchema>

function buildCSS({ theme, include, prefix }: Omit<CompileRequest, 'classes'>): string {
  const prefixDirective = prefix ? ` prefix(${prefix})` : ''

  // Handling prefixes like this is brittle and you may not want to do this
  const themedCSS = prefix
    ? themeCSS.replace('@theme default {', `@theme default${prefixDirective} {`)
    : themeCSS

  const customTheme = theme && prefix
    ? theme.replace(/@theme\s*{/g, `@theme${prefixDirective} {`)
    : theme

  return `
${include.includes('typography') ? '@plugin "@tailwindcss/typography"; @config "./tailwind.config.js";' : ''}

@layer theme, base, components, utilities;

@layer theme {
  ${themedCSS}
}

${customTheme}

${include.includes('preflight') ? `
@layer base {
  ${preflightCSS}
}
` : ''}

@layer utilities {
  ${utilitiesCSS}
}
`
}

export default {
  async fetch(request: Request) {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders })
    }

    if (request.method !== 'POST') {
      return new Response('Send a POST request with { classes: string[] }', {
        status: 405,
        headers: { Allow: 'POST, OPTIONS', ...corsHeaders },
      })
    }

    // Parse and validate request body
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return new Response('Invalid JSON body', { status: 400, headers: corsHeaders })
    }

    const result = requestSchema.safeParse(body)
    if (!result.success) {
      return Response.json(
        { error: 'Invalid request', issues: z.prettifyError(result.error) },
        { status: 400, headers: corsHeaders },
      )
    }

    const { classes, ...options } = result.data

    // Build complete CSS with options
    const css = buildCSS(options)

    try {
      // Compile with Tailwind
      const compiler = await tailwindcss.compile(css, {
        base: '/',
        // We need to handle the @plugin and @config we added earlier
        loadModule: async (id: string, base: string) => {
          if (id === '@tailwindcss/typography') {
            return { module: typographyPlugin, base, path: id }
          }
          if (id === './tailwind.config.js') {
            return { module: tailwindConfig, base, path: id }
          }
          throw new Error(`Cannot load module: ${id}`)
        },
      })

      // Build CSS for the requested classes
      const output = compiler.build(classes)

      return new Response(output, {
        headers: { 'Content-Type': 'text/css', ...corsHeaders },
      })
    } catch (error) {
      console.error('Error generating CSS:', error)
      return new Response('Error generating CSS', { status: 500, headers: corsHeaders })
    }
  },
}
