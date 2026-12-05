/** A category as set up in the GoDaddy store, e.g. { slug: "club-holiday", label: "Club Holiday" }. */
export interface StoreCategory {
  slug: string;
  label: string;
}

/** One choice within an option, e.g. "Size 10", with what it costs. */
export interface ProductOptionValue {
  label: string;
  minPricePence: number;
  maxPricePence: number;
}

/** A choice the buyer makes on the GoDaddy store, e.g. Size or Menu, in the store's order. */
export interface ProductOption {
  name: string;
  values: ProductOptionValue[];
}

/** Plain, serialisable shape of a product shown on /shop (bought on the GoDaddy store). */
export interface ProductRecord {
  id: string;
  /** The GoDaddy product name (URL slug), e.g. "g4mo-jersey". Also the site's page: /shop/<slug>/. */
  slug: string;
  /** Display name, e.g. "Golf Day - 4 Ball Entry". */
  name: string;
  /** Plain-text description from the store (may be empty). */
  description: string;
  /** Lowest and highest variant price, in pence. */
  minPricePence: number;
  maxPricePence: number;
  currency: string;
  /** Site category id (src/data/shop.json), "store:<slug>" for a GoDaddy category with its own section, or "other". Set by ShopService. */
  categoryId: string;
  /** Heading for a "store:" section (the GoDaddy category's label). Set by ShopService. */
  categoryLabel?: string;
  /** The GoDaddy categories the product is in (used to pick its section). */
  storeCategories: StoreCategory[];
  /** The product's page on the GoDaddy store, where it is bought. */
  url: string;
  /** Only set when the photo is approved for the website (no player photos on the site). */
  imageUrl: string | null;
  /** Sizes and other choices; empty for a single-variant product. */
  options: ProductOption[];
}

/** "Golf Day" → "golf-day", matching how GoDaddy names its categories. */
export function slugify(text: string): string {
  // NFKD splits "á" into "a" + an accent mark (U+0300–U+036F), which is then dropped.
  return text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const CURRENCY_SYMBOLS: Record<string, string> = { GBP: '£', EUR: '€' };

/** A product from the club shop. Checkout always happens on the GoDaddy store. */
export class Product {
  constructor(public readonly record: ProductRecord) {}

  get id(): string {
    return this.record.id;
  }

  get name(): string {
    return this.record.name;
  }

  /** Where it's bought: the product's page on the GoDaddy store. */
  get url(): string {
    return this.record.url;
  }

  get slug(): string {
    return this.record.slug;
  }

  /** The product's page on this site. */
  get pageUrl(): string {
    return `/shop/${this.record.slug}/`;
  }

  /** The store description, or "" when it only repeats the product's name. */
  get description(): string {
    const text = this.record.description.trim();
    return text.toLowerCase() === this.record.name.trim().toLowerCase() ? '' : text;
  }

  get options(): ProductOption[] {
    return this.record.options;
  }

  /**
   * Text for the buy button. GoDaddy can't open a product with a choice already made (its page
   * address doesn't carry the size), so the choice happens there and the button says so.
   */
  get buyLabel(): string {
    if (!this.record.options.length) return 'Buy on the club shop';
    return `Choose your ${this.record.options.map((o) => o.name.toLowerCase()).join(' and ')} and buy`;
  }

  /** "8, 10, 12" or, when choices cost different amounts, "5-9 (£33.00), S-M (£42.00)". */
  optionSummary(option: ProductOption): string {
    return option.values.map((v) => {
      const price = this.optionPriceLabel(v);
      return price ? `${v.label} (${price})` : v.label;
    }).join(', ');
  }

  /** Price for one option choice, only when choices cost different amounts ("£33.00"), else null. */
  optionPriceLabel(value: ProductOptionValue): string | null {
    if (this.record.maxPricePence === this.record.minPricePence) return null;
    const min = this.format(value.minPricePence);
    return value.maxPricePence > value.minPricePence ? `From ${min}` : min;
  }

  get categoryId(): string {
    return this.record.categoryId;
  }

  get imageUrl(): string | null {
    return this.record.imageUrl;
  }

  /** "£34.20", or "From £10.00" when variants cost different amounts. */
  get priceLabel(): string {
    const { minPricePence, maxPricePence } = this.record;
    const min = this.format(minPricePence);
    return maxPricePence > minPricePence ? `From ${min}` : min;
  }

  /** First sentence-ish of the description, for a product card. */
  summary(maxLength = 140): string {
    const text = this.record.description.trim();
    if (text.length <= maxLength) return text;
    const cut = text.slice(0, maxLength);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), maxLength - 20)).trimEnd()}…`;
  }

  private format(pence: number): string {
    const symbol = CURRENCY_SYMBOLS[this.record.currency] ?? `${this.record.currency} `;
    return `${symbol}${(pence / 100).toFixed(2)}`;
  }

  toJSON() {
    return { ...this.record, priceLabel: this.priceLabel };
  }
}
