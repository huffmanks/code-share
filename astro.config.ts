import preact from "@astrojs/preact";
import starlight from "@astrojs/starlight";
import { defineConfig, passthroughImageService } from "astro/config";
import { fileURLToPath, URL } from "node:url";
import starlightPageContextAction from "starlight-page-context-action";
import starlightThemeRapide from "starlight-theme-rapide";

export default defineConfig({
  vite: {
    resolve: {
      alias: [
        {
          find: "@",
          replacement: fileURLToPath(new URL("./src", import.meta.url)),
        },
      ],
    },
  },
  site: "https://codeshare.huffmanks.com",
  image: {
    service: passthroughImageService(),
  },
  integrations: [
    preact(),
    starlight({
      title: "CodeShare",
      description:
        "CodeShare is your go-to platform for clear, practical coding guides and reusable code snippets.",
      head: [
        {
          tag: "meta",
          attrs: {
            name: "image",
            property: "image",
            content: "https://codeshare.huffmanks.com/meta.png",
          },
        },
        {
          tag: "meta",
          attrs: {
            name: "og:image",
            property: "og:image",
            content: "https://codeshare.huffmanks.com/meta.png",
          },
        },
        {
          tag: "meta",
          attrs: {
            name: "twitter:image",
            property: "twitter:image",
            content: "https://codeshare.huffmanks.com/meta.png",
          },
        },
      ],
      customCss: ["./src/styles/global.css"],
      logo: {
        src: "./src/assets/logo.svg",
      },
      routeMiddleware: "./src/route-data.ts",
      components: {
        ContentPanel: "./src/components/content-panel.astro",
        SocialIcons: "./src/components/social-icons.astro",
        ThemeSelect: "./src/components/theme-select.astro",
      },
      tableOfContents: {
        minHeadingLevel: 2,
        maxHeadingLevel: 5,
      },
      plugins: [
        starlightThemeRapide(),
        starlightPageContextAction({
          prompt: "Read {url}. I want to ask questions about it.",
          position: "above-toc",
          layout: "compact",
          sticky: false,
          llmsTxt: true,
          actions: {
            copy: true,
            viewMarkdown: true,
            chatgpt: true,
            claude: true,
            t3chat: false,
            scrollTop: true,
          },
        }),
      ],
      expressiveCode: {
        frames: {
          removeCommentsWhenCopyingTerminalFrames: true,
        },
        useThemedScrollbars: false,
        styleOverrides: {
          frames: {
            inlineButtonBackground: "rgb(39, 39, 42)",
            inlineButtonForeground: "var(--sl-color-accent-high)",
            inlineButtonBorder: "var(--sl-color-gray-5)",
            inlineButtonBackgroundActiveOpacity: "1",
            inlineButtonBackgroundHoverOrFocusOpacity: "1",
            inlineButtonBackgroundIdleOpacity: "1",
            inlineButtonBorderOpacity: "1",
            tooltipSuccessBackground: "#2b7256",
            tooltipSuccessForeground: "#e3dcdc",
          },
        },
      },
      sidebar: [
        {
          label: "Guides",
          items: [
            {
              label: "Linux",
              collapsed: true,
              items: [
                {
                  label: "Getting started",
                  slug: "guides/linux",
                },
                {
                  label: "SSH",
                  slug: "guides/linux/ssh",
                },
                {
                  label: "Security",
                  slug: "guides/linux/security",
                },
                {
                  label: "Programs",
                  collapsed: true,
                  items: [{ autogenerate: { directory: "guides/linux/programs" } }],
                },
                {
                  label: "Storage",
                  collapsed: true,
                  items: [{ autogenerate: { directory: "guides/linux/storage" } }],
                },
                {
                  label: "Miscellaneous",
                  collapsed: true,
                  items: [{ autogenerate: { directory: "guides/linux/miscellaneous" } }],
                },
              ],
            },
            {
              label: "macOS",
              collapsed: true,
              items: [
                {
                  label: "Getting started",
                  slug: "guides/macos",
                },
                {
                  label: "nix-darwin",
                  slug: "guides/macos/nix-darwin",
                },
                {
                  label: "Programs",
                  collapsed: true,
                  items: [{ autogenerate: { directory: "guides/macos/programs" } }],
                },
              ],
            },
            {
              label: "Docker",
              collapsed: true,
              items: [
                {
                  label: "Getting started",
                  slug: "guides/docker",
                },
                {
                  label: "Dockerfile",
                  slug: "guides/docker/dockerfile",
                },
                {
                  label: "Apps",
                  collapsed: true,
                  items: [{ autogenerate: { directory: "guides/docker/apps" } }],
                },
                {
                  label: "Archived",
                  collapsed: true,
                  items: [{ autogenerate: { directory: "guides/docker/archived" } }],
                },
              ],
            },
            {
              label: "Android",
              collapsed: true,
              items: [
                {
                  label: "Getting started",
                  slug: "guides/android",
                },
                {
                  label: "Tablet reflashing",
                  slug: "guides/android/tablet-reflashing",
                },
              ],
            },
            {
              label: "Windows",
              collapsed: true,
              items: [
                {
                  label: "Getting started",
                  slug: "guides/windows",
                },
              ],
            },
          ],
        },
        {
          label: "Cheatsheets",
          collapsed: true,
          items: [
            {
              label: "cron",
              link: "cheatsheets/cron/",
            },
            {
              label: "docker",
              link: "cheatsheets/docker/",
            },
            {
              label: "ffmpeg",
              link: "cheatsheets/ffmpeg/",
            },
            {
              label: "git",
              link: "cheatsheets/git/",
            },
            {
              label: "golang",
              link: "cheatsheets/golang/",
            },
            {
              label: "jq",
              link: "cheatsheets/jq/",
            },
            {
              label: "markdown",
              link: "cheatsheets/markdown/",
            },
            {
              label: "nano",
              link: "cheatsheets/nano/",
            },
            {
              label: "networking",
              link: "cheatsheets/networking/",
            },
            {
              label: "pdf",
              link: "cheatsheets/pdf/",
            },
            {
              label: "postgresql",
              link: "cheatsheets/postgresql/",
            },
            {
              label: "python",
              link: "cheatsheets/python/",
            },
            {
              label: "regex",
              link: "cheatsheets/regex/",
            },
            {
              label: "terminal",
              link: "cheatsheets/terminal/",
            },
            {
              label: "vim",
              link: "cheatsheets/vim/",
            },
          ],
        },
        {
          label: "Snippets",
          link: "snippets/",
          attrs: {
            class: "sidebar-link",
            "data-astro-prefetch": "false",
          },
        },
      ],
    }),
  ],
});
