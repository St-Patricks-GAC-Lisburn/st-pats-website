import { json } from '../../lib/json';
import { shopService } from '../../lib/services';

/** Shop categories with the products on sale in each (bought on the GoDaddy store). */
export async function GET() {
  const sections = await shopService.sections();
  return json({
    source: shopService.providerName,
    storeUrl: shopService.storeUrl,
    sections: sections.map((s) => ({ ...s.category, products: s.products })),
  });
}
