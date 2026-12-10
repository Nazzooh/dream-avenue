import React from 'react';
import { Helmet } from 'react-helmet-async';
import { CONTACT_INFO } from '@/constants/contact';

export const SITE_URL = 'https://dream-avenue.in';
export const SITE_NAME = 'Dream Avenue Event Hall';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.jpg`;

export interface FAQItemSchema {
  question: string;
  answer: string;
}

export interface BreadcrumbItemSchema {
  name: string;
  url: string;
}

interface SEOHeadProps {
  title?: string;
  description?: string;
  keywords?: string;
  image?: string;
  imageAlt?: string;
  url?: string;
  type?: 'website' | 'article' | 'event';
  noindex?: boolean;
  faqs?: FAQItemSchema[];
  breadcrumbs?: BreadcrumbItemSchema[];
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function toAbsoluteUrl(value: string): string {
  try {
    return new URL(value, `${SITE_URL}/`).toString();
  } catch {
    return `${SITE_URL}/`;
  }
}

export const SEOHead: React.FC<SEOHeadProps> = ({
  title = `${SITE_NAME} | Weddings, Receptions & Events in Calicut`,
  description = 'A contemporary event hall for weddings, receptions, family milestones, and business gatherings in Kozhikode, Kerala. Explore the venue and check availability.',
  keywords = 'Dream Avenue Event Hall, wedding hall Calicut, event venue Kozhikode, reception hall Kerala, convention hall Feroke, Karuvanthiruthy event venue',
  image = DEFAULT_OG_IMAGE,
  imageAlt = 'Dream Avenue Event Hall in Kozhikode, Kerala',
  url = `${SITE_URL}/`,
  type = 'website',
  noindex = false,
  faqs,
  breadcrumbs,
  jsonLd,
}) => {
  const canonicalUrl = toAbsoluteUrl(url);
  const absoluteImage = toAbsoluteUrl(image);
  const graphNodes: Array<Record<string, unknown>> = [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
    },
    {
      '@type': 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      name: title,
      description,
      url: canonicalUrl,
      isPartOf: { '@id': `${SITE_URL}/#website` },
    },
  ];

  if (type === 'event') {
    graphNodes.push({
      '@type': ['EventVenue', 'LocalBusiness'],
      '@id': `${SITE_URL}/#venue`,
      name: SITE_NAME,
      description,
      url: `${SITE_URL}/`,
      image: absoluteImage,
      telephone: CONTACT_INFO.phones.main,
      email: CONTACT_INFO.emails.primary,
      address: {
        '@type': 'PostalAddress',
        streetAddress: `${CONTACT_INFO.address.street}, ${CONTACT_INFO.address.area}`,
        addressLocality: CONTACT_INFO.address.city,
        addressRegion: CONTACT_INFO.address.state,
        postalCode: CONTACT_INFO.address.pincode,
        addressCountry: 'IN',
      },
      hasMap: CONTACT_INFO.links.googleMaps,
      areaServed: ['Kozhikode', 'Calicut', 'Feroke', 'Karuvanthiruthy'],
    });
  }

  if (type === 'article') {
    graphNodes.push({
      '@type': 'Article',
      headline: title,
      description,
      image: absoluteImage,
      url: canonicalUrl,
      publisher: { '@id': `${SITE_URL}/#website` },
    });
  }

  if (faqs?.length) {
    graphNodes.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: faqs.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    });
  }

  if (breadcrumbs?.length) {
    graphNodes.push({
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.name,
        item: toAbsoluteUrl(crumb.url),
      })),
    });
  }

  if (jsonLd) {
    graphNodes.push(...(Array.isArray(jsonLd) ? jsonLd : [jsonLd]));
  }

  const schemaData = { '@context': 'https://schema.org', '@graph': graphNodes };

  return (
    <Helmet>
      <html lang="en" />
      <title>{title}</title>
      <meta name="description" content={description} />
      {!noindex && <meta name="keywords" content={keywords} />}
      <meta
        name="robots"
        content={noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'}
      />

      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={absoluteImage} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={imageAlt} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:type" content={type === 'article' ? 'article' : 'website'} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="en_IN" />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={canonicalUrl} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={absoluteImage} />
      <meta name="twitter:image:alt" content={imageAlt} />

      {!noindex && <link rel="canonical" href={canonicalUrl} />}
      {!noindex && <script type="application/ld+json">{JSON.stringify(schemaData)}</script>}
    </Helmet>
  );
};
