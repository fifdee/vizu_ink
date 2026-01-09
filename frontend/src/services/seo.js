/**
 * SEO Service
 * Helper methods to update document title and meta tags.
 */

const DEFAULT_TITLE = 'Mockup Generator - Create High Quality Mockups'
const DEFAULT_DESCRIPTION = 'Free online mockup generator. Create professional product mockups for your print on demand business in seconds. Thousands of high-quality templates.'

export const SEO = {
    /**
     * Update the document title and meta description
     * @param {string} title - Page title
     * @param {string} description - Meta description
     */
    update(title, description, image, url) {
        document.title = title ? `${title} | Vizu` : DEFAULT_TITLE

        // Update Meta Description
        let metaDesc = document.querySelector('meta[name="description"]')
        if (!metaDesc) {
            metaDesc = document.createElement('meta')
            metaDesc.name = 'description'
            document.head.appendChild(metaDesc)
        }
        metaDesc.content = description || DEFAULT_DESCRIPTION

        // Update Open Graph tags
        this.updateMeta('og:title', title || DEFAULT_TITLE)
        this.updateMeta('og:description', description || DEFAULT_DESCRIPTION)
        if (image) this.updateMeta('og:image', image)
        if (url) this.updateMeta('og:url', url)
        this.updateMeta('og:type', 'website')
        this.updateMeta('og:site_name', 'Vizu Mockups')

        // Update Twitter tags
        this.updateMeta('twitter:card', 'summary_large_image', 'name')
        this.updateMeta('twitter:title', title || DEFAULT_TITLE, 'name')
        this.updateMeta('twitter:description', description || DEFAULT_DESCRIPTION, 'name')
        if (image) this.updateMeta('twitter:image', image, 'name')
    },

    updateMeta(property, content, attrName = 'property') {
        let tag = document.querySelector(`meta[${attrName}="${property}"]`)
        if (!tag) {
            tag = document.createElement('meta')
            tag.setAttribute(attrName, property)
            document.head.appendChild(tag)
        }
        tag.content = content
    },

    reset() {
        this.update(DEFAULT_TITLE, DEFAULT_DESCRIPTION)
    }
}
