import type {
  AvailabilityStatus,
  RawSupplierListing,
  SupplierName
} from '../../../shared/types.js';

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

const VALID_SUPPLIERS = new Set<SupplierName>(['Hotelbeds', 'WebBeds', 'DidaTravel']);

export function parseSupplierCsv(csvText: string): {
  listings: RawSupplierListing[];
  errors: string[];
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { listings: [], errors: ['CSV must contain a header row and at least one data row'] };
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  const listings: RawSupplierListing[] = [];
  const errors: string[] = [];

  for (let rowIdx = 1; rowIdx < lines.length; rowIdx++) {
    const values = splitCsvLine(lines[rowIdx]);
    if (values.length !== headers.length) {
      errors.push(`Row ${rowIdx + 1}: expected ${headers.length} columns, got ${values.length}`);
      continue;
    }

    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] ?? '';
    });

    const supplier = row.supplier as SupplierName;
    if (!VALID_SUPPLIERS.has(supplier)) {
      errors.push(`Row ${rowIdx + 1}: unsupported supplier "${row.supplier}"`);
      continue;
    }

    const lat = Number(row.latitude);
    const lon = Number(row.longitude);
    const basePrice = Number(row.basePrice);
    const taxesAndFees = Number(row.taxesAndFees || 0);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      errors.push(`Row ${rowIdx + 1}: invalid coordinates (${row.latitude}, ${row.longitude})`);
      continue;
    }
    if (!Number.isFinite(basePrice) || basePrice <= 0) {
      errors.push(`Row ${rowIdx + 1}: invalid basePrice "${row.basePrice}"`);
      continue;
    }

    const availability = (row.availability || 'Available') as AvailabilityStatus;

    listings.push({
      supplier,
      supplierHotelCode: row.supplierHotelCode,
      name: row.name,
      address: row.address,
      city: row.city,
      country: row.country || 'UAE',
      postalCode: row.postalCode || undefined,
      phone: row.phone || undefined,
      starRating: Number(row.starRating || 3),
      propertyType: row.propertyType || 'Hotel',
      latitude: lat,
      longitude: lon,
      amenities: (row.amenities || '')
        .split('|')
        .map((a) => a.trim())
        .filter(Boolean),
      offers: [
        {
          offerCode: row.offerCode || `${supplier.slice(0, 2).toUpperCase()}-${row.supplierHotelCode}`,
          roomType: row.roomType || 'Standard Room',
          mealPlan: row.mealPlan || 'RO',
          cancellation: row.cancellation || 'Free cancellation',
          basePrice,
          taxesAndFees,
          availability
        }
      ]
    });
  }

  return { listings, errors };
}
