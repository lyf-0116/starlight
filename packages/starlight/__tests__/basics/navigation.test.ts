import { describe, expect, test, vi } from 'vitest';
import {
	flattenSidebar,
	getPrevNextLinks,
	getSidebar,
	getSidebarFromConfig,
} from '../../src/utils/navigation';
import { SidebarItemSchema } from '../../src/schemas/sidebar';

vi.mock('astro:content', async () =>
	(await import('../test-utils')).mockedAstroContent({
		docs: [
			['index.mdx', { title: 'Home Page' }],
			['environmental-impact.md', { title: 'Eco-friendly docs' }],
			['guides/authoring-content.mdx', { title: 'Authoring Markdown' }],
			['reference/frontmatter.md', { title: 'Frontmatter Reference', sidebar: { hidden: true } }],
			['guides/project-structure.mdx', { title: 'Project Structure' }],
			['Getting Started/intro.md', { title: 'Introduction' }],
		],
	})
);

describe('getSidebar', () => {
	test('returns an array of sidebar entries', () => {
		expect(getSidebar('/', undefined)).toMatchInlineSnapshot(`
			[
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/",
			    "isCurrent": true,
			    "label": "Home Page",
			    "type": "link",
			  },
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/environmental-impact/",
			    "isCurrent": false,
			    "label": "Eco-friendly docs",
			    "type": "link",
			  },
			  {
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "collapsed": false,
			    "entries": [
			      {
			        "attrs": {},
			        "autogenerate": {
			          "directory": "",
			        },
			        "badge": undefined,
			        "href": "/getting-started/intro/",
			        "isCurrent": false,
			        "label": "Introduction",
			        "type": "link",
			      },
			    ],
			    "key": "/getting-started/intro",
			    "label": "Getting Started",
			    "type": "group",
			  },
			  {
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "collapsed": false,
			    "entries": [
			      {
			        "attrs": {},
			        "autogenerate": {
			          "directory": "",
			        },
			        "badge": undefined,
			        "href": "/guides/authoring-content/",
			        "isCurrent": false,
			        "label": "Authoring Markdown",
			        "type": "link",
			      },
			      {
			        "attrs": {},
			        "autogenerate": {
			          "directory": "",
			        },
			        "badge": undefined,
			        "href": "/guides/project-structure/",
			        "isCurrent": false,
			        "label": "Project Structure",
			        "type": "link",
			      },
			    ],
			    "key": "/guides/authoring-content",
			    "label": "guides",
			    "type": "group",
			  },
			]
		`);
	});

	test.each(['/', '/environmental-impact/', '/guides/authoring-content/'])(
		'marks current path with isCurrent: %s',
		(currentPath) => {
			const items = flattenSidebar(getSidebar(currentPath, undefined));
			const currentItems = items.filter((item) => item.type === 'link' && item.isCurrent);
			expect(currentItems).toHaveLength(1);
			const currentItem = currentItems[0];
			if (currentItem?.type !== 'link') throw new Error('Expected current item to be link');
			expect(currentItem.href).toBe(currentPath);
		}
	);

	test('ignore trailing slashes when marking current path with isCurrent', () => {
		const pathWithTrailingSlash = '/environmental-impact/';
		const items = flattenSidebar(getSidebar(pathWithTrailingSlash, undefined));
		const currentItems = items.filter((item) => item.type === 'link' && item.isCurrent);
		expect(currentItems).toMatchInlineSnapshot(`
			[
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/environmental-impact/",
			    "isCurrent": true,
			    "label": "Eco-friendly docs",
			    "type": "link",
			  },
			]
		`);
	});

	test('nests files in subdirectory in group when autogenerating', () => {
		const sidebar = getSidebar('/', undefined);
		expect(sidebar.every((item) => item.type === 'group' || !item.href.startsWith('/guides/')));
		const guides = sidebar.find((item) => item.type === 'group' && item.label === 'guides');
		expect(guides?.type).toBe('group');
		// @ts-expect-error — TypeScript doesn’t know we know we’re in a group.
		expect(guides.entries).toHaveLength(2);
	});

	test('uses page title as label when autogenerating', () => {
		const sidebar = getSidebar('/', undefined);
		const homeLink = sidebar.find((item) => item.type === 'link' && item.href === '/');
		expect(homeLink?.label).toBe('Home Page');
	});

	test('uses cached intermediate sidebars', async () => {
		// Reset the modules registry so that re-importing `utils/navigation.ts` re-evaluates the
		// module and clears the cache of intermediate sidebars from previous tests in this file.
		vi.resetModules();
		const navigation = await import('../../src/utils/navigation');
		const routing = await import('../../src/utils/routing');

		const getLocaleRoutes = vi.spyOn(routing, 'getLocaleRoutes');

		navigation.getSidebar('/', undefined);
		navigation.getSidebar('/environmental-impact/', undefined);
		navigation.getSidebar('/guides/authoring-content/', undefined);

		expect(getLocaleRoutes).toHaveBeenCalledOnce();

		getLocaleRoutes.mockRestore();
	});

	test('only ever marks a single entry current across consecutive pages', () => {
		for (const pathname of ['/', '/environmental-impact/', '/guides/authoring-content/']) {
			const currentEntries = flattenSidebar(getSidebar(pathname, undefined)).filter(
				(entry) => entry.isCurrent
			);
			expect(currentEntries).toHaveLength(1);
			expect(currentEntries[0]?.href).toBe(pathname);
		}
	});

	test('does not write per-page current state back to the shared cached sidebar', () => {
		// The first call populates the shared intermediate sidebar cache for this locale.
		const firstPage = getSidebar('/environmental-impact/', undefined);
		expect(flattenSidebar(firstPage).filter((entry) => entry.isCurrent)).toHaveLength(1);
		// A subsequent page gets a fresh view and must not keep the previous page’s current flag.
		const secondPage = getSidebar('/guides/authoring-content/', undefined);
		const secondPageCurrent = flattenSidebar(secondPage).filter((entry) => entry.isCurrent);
		expect(secondPageCurrent).toHaveLength(1);
		expect(secondPageCurrent[0]?.href).toBe('/guides/authoring-content/');
		// Mutating the returned view must not affect the view returned for another page.
		if (secondPage[0]?.type === 'link') secondPage[0].label = 'Mutated';
		const thirdPage = getSidebar('/', undefined);
		expect(thirdPage[0]?.type === 'link' && thirdPage[0].label).not.toBe('Mutated');
	});

	test('derives stable, unique group keys from the config path', () => {
		const collectKeys = (entries: ReturnType<typeof getSidebar>): string[] =>
			entries.flatMap((entry) =>
				entry.type === 'group' ? [entry.key ?? '', ...collectKeys(entry.entries)] : []
			);

		const firstPageKeys = collectKeys(getSidebar('/', undefined));
		const secondPageKeys = collectKeys(getSidebar('/environmental-impact/', undefined));

		// Keys are present on every group.
		expect(firstPageKeys.every(Boolean)).toBe(true);
		// Keys are unique within a sidebar, including same-named groups in different branches.
		expect(new Set(firstPageKeys).size).toBe(firstPageKeys.length);
		// Keys are stable across pages, so persisted state can be restored by key.
		expect(secondPageKeys).toEqual(firstPageKeys);
	});

	test('gives same-named groups in different config branches distinct keys', () => {
		const sidebar = getSidebarFromConfig(
			[
				{
					label: 'Resources',
					translations: {},
					items: [
						{ label: 'Plugins', translations: {}, link: '/plugins' },
						{
							label: 'Guides',
							translations: {},
							items: [{ label: 'Start', translations: {}, link: '/guides/start' }],
						},
					],
				},
				{
					label: 'Resources',
					translations: {},
					items: [{ label: 'Themes', translations: {}, link: '/themes' }],
				},
			],
			'/plugins',
			undefined
		);
		const groups = sidebar.filter((entry) => entry.type === 'group');
		expect(groups).toHaveLength(2);
		expect(groups[0]?.type === 'group' && groups[1]?.type === 'group').toBe(true);
		if (groups[0]?.type !== 'group' || groups[1]?.type !== 'group') return;
		expect(groups[0].key).not.toBe(groups[1].key);
		// The nested same-position group also gets its own namespaced key.
		const nestedGroup = groups[0].entries.find((entry) => entry.type === 'group');
		expect(nestedGroup?.type === 'group' && nestedGroup.key?.startsWith(groups[0].key!)).toBe(true);
	});
});

describe('root autogeneration', () => {
	test.each(['', '/'])('matches the default sidebar for directory "%s"', (directory) => {
		const expected = getSidebarFromConfig(undefined, '/environmental-impact/', undefined);
		expect(expected).toHaveLength(4);
		expect(
			getSidebarFromConfig(
				[SidebarItemSchema.parse({ autogenerate: { directory } })],
				'/environmental-impact/',
				undefined
			)
		).toEqual(expected);
	});
});

describe('flattenSidebar', () => {
	test('flattens nested sidebar array', () => {
		const sidebar = getSidebar('/', undefined);
		const flattened = flattenSidebar(sidebar);
		// Sidebar should include some nested group items.
		expect(sidebar.some((item) => item.type === 'group')).toBe(true);
		// Flattened sidebar should only include link items.
		expect(flattened.every((item) => item.type === 'link')).toBe(true);

		expect(flattened).toMatchInlineSnapshot(`
			[
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/",
			    "isCurrent": true,
			    "label": "Home Page",
			    "type": "link",
			  },
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/environmental-impact/",
			    "isCurrent": false,
			    "label": "Eco-friendly docs",
			    "type": "link",
			  },
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/getting-started/intro/",
			    "isCurrent": false,
			    "label": "Introduction",
			    "type": "link",
			  },
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/guides/authoring-content/",
			    "isCurrent": false,
			    "label": "Authoring Markdown",
			    "type": "link",
			  },
			  {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/guides/project-structure/",
			    "isCurrent": false,
			    "label": "Project Structure",
			    "type": "link",
			  },
			]
		`);
	});
});

describe('getPrevNextLinks', () => {
	test('returns stable previous/next values', () => {
		const sidebar = getSidebar('/environmental-impact/', undefined);
		const links = getPrevNextLinks(sidebar, true, {});
		expect(links).toMatchInlineSnapshot(`
			{
			  "next": {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/getting-started/intro/",
			    "isCurrent": false,
			    "label": "Introduction",
			    "type": "link",
			  },
			  "prev": {
			    "attrs": {},
			    "autogenerate": {
			      "directory": "",
			    },
			    "badge": undefined,
			    "href": "/",
			    "isCurrent": false,
			    "label": "Home Page",
			    "type": "link",
			  },
			}
		`);
	});

	test('returns no links when pagination is disabled', () => {
		const sidebar = getSidebar('/environmental-impact/', undefined);
		const links = getPrevNextLinks(sidebar, false, {});
		expect(links).toEqual({ prev: undefined, next: undefined });
	});

	test('returns no previous link for first item', () => {
		const sidebar = getSidebar('/', undefined);
		const links = getPrevNextLinks(sidebar, true, {});
		expect(links.prev).toBeUndefined();
	});

	test('returns no next link for last item', () => {
		const sidebar = getSidebar('/guides/project-structure/', undefined);
		const links = getPrevNextLinks(sidebar, true, {});
		expect(links.next).toBeUndefined();
	});

	test('final parameter can disable prev/next', () => {
		const sidebar = getSidebar('/environmental-impact/', undefined);
		expect(getPrevNextLinks(sidebar, true, { prev: true }).prev).toBeDefined();
		expect(getPrevNextLinks(sidebar, true, { prev: false }).prev).toBeUndefined();
		expect(getPrevNextLinks(sidebar, true, { next: true }).next).toBeDefined();
		expect(getPrevNextLinks(sidebar, true, { next: false }).next).toBeUndefined();
	});

	test('final parameter can set custom link label with string', () => {
		const sidebar = getSidebar('/environmental-impact/', undefined);
		const withDefaultLabels = getPrevNextLinks(sidebar, true, {});
		const withCustomLabels = getPrevNextLinks(sidebar, true, { prev: 'x', next: 'y' });
		expect(withCustomLabels.prev?.label).toBe('x');
		expect(withCustomLabels.prev?.label).not.toBe(withDefaultLabels.prev?.label);
		expect(withCustomLabels.next?.label).toBe('y');
		expect(withCustomLabels.next?.label).not.toBe(withDefaultLabels.next?.label);
	});

	test('final parameter can set custom link label with object', () => {
		const sidebar = getSidebar('/environmental-impact/', undefined);
		const withDefaultLabels = getPrevNextLinks(sidebar, true, {});
		const withCustomLabels = getPrevNextLinks(sidebar, true, {
			prev: { label: 'x' },
			next: { label: 'y' },
		});
		expect(withCustomLabels.prev?.label).toBe('x');
		expect(withCustomLabels.prev?.label).not.toBe(withDefaultLabels.prev?.label);
		expect(withCustomLabels.next?.label).toBe('y');
		expect(withCustomLabels.next?.label).not.toBe(withDefaultLabels.next?.label);
	});

	test('final parameter can set custom link destination', () => {
		const sidebar = getSidebar('/environmental-impact/', undefined);
		const withDefaults = getPrevNextLinks(sidebar, true, {});
		const withCustomLinks = getPrevNextLinks(sidebar, true, {
			prev: { link: '/x' },
			next: { link: '/y' },
		});
		expect(withCustomLinks.prev?.href).toBe('/x');
		expect(withCustomLinks.prev?.href).not.toBe(withDefaults.prev?.href);
		expect(withCustomLinks.prev?.label).toBe(withDefaults.prev?.label);
		expect(withCustomLinks.next?.href).toBe('/y');
		expect(withCustomLinks.next?.href).not.toBe(withDefaults.next?.href);
		expect(withCustomLinks.next?.label).toBe(withDefaults.next?.label);
	});

	test('final parameter can set custom link even if no default link existed', () => {
		const sidebar = getSidebar('/', undefined);
		const withDefaults = getPrevNextLinks(sidebar, true, {});
		const withCustomLinks = getPrevNextLinks(sidebar, true, {
			prev: { link: 'x', label: 'X' },
		});
		expect(withDefaults.prev).toBeUndefined();
		expect(withCustomLinks.prev).toEqual({
			type: 'link',
			href: 'x',
			label: 'X',
			isCurrent: false,
			attrs: {},
		});
	});

	test('final parameter can override global pagination toggle', () => {
		const sidebar = getSidebar('/environmental-impact/', undefined);
		const withDefaults = getPrevNextLinks(sidebar, true, {});
		const withOverrides = getPrevNextLinks(sidebar, false, { prev: true, next: true });
		expect(withOverrides).toEqual(withDefaults);
	});
});
