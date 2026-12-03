import { Calendar, MapPin, Search, Users, BedDouble } from 'lucide-react';

export interface SearchCriteria {
  city: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children: number;
}

interface HeroSearchProps {
  criteria: SearchCriteria;
  destinations: string[];
  onChange: (next: SearchCriteria) => void;
  onSubmit: () => void;
}

export function HeroSearch({
  criteria,
  destinations,
  onChange,
  onSubmit
}: HeroSearchProps) {
  return (
    <>
      <section className="hero-banner">
        <svg
          className="hero-skyline"
          viewBox="0 0 520 150"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M40 150V105H68V150M80 150V82H106V150M122 150V95H150V150M176 150V62H206V150M242 150L255 12L268 150M295 150V76H326V150M348 150V52H378V150M410 150V88H446V150M460 150V100H495V150"
            stroke="white"
            strokeWidth="2.5"
          />
          <path
            d="M0 132C140 90 310 165 520 95"
            stroke="#f472b6"
            strokeWidth="2"
          />
        </svg>

        <div className="hero-content">
          <h1>Find the right stay for every journey.</h1>
          <p>
            Compare unified hotel inventory from Hotelbeds, WebBeds, and DidaTravel in one place.
          </p>
        </div>
      </section>

      <div className="search-dock-wrap">
        <form
          className="search-dock"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <label className="dock-field">
            <MapPin size={16} color="#7c3aed" />
            <span style={{ flex: 1 }}>
              <span className="dock-field-label">Destination</span>
              <select
                value={criteria.city}
                onChange={(e) => onChange({ ...criteria, city: e.target.value })}
              >
                <option value="All">All Destinations</option>
                {destinations.map((dest) => (
                  <option key={dest} value={dest}>
                    {dest}
                  </option>
                ))}
              </select>
            </span>
          </label>

          <label className="dock-field">
            <Calendar size={16} color="#7c3aed" />
            <span style={{ flex: 1 }}>
              <span className="dock-field-label">Check-in</span>
              <input
                type="date"
                value={criteria.checkIn}
                onChange={(e) => onChange({ ...criteria, checkIn: e.target.value })}
              />
            </span>
          </label>

          <label className="dock-field">
            <Calendar size={16} color="#7c3aed" />
            <span style={{ flex: 1 }}>
              <span className="dock-field-label">Check-out</span>
              <input
                type="date"
                value={criteria.checkOut}
                onChange={(e) => onChange({ ...criteria, checkOut: e.target.value })}
              />
            </span>
          </label>

          <label className="dock-field">
            <BedDouble size={16} color="#7c3aed" />
            <span style={{ flex: 1 }}>
              <span className="dock-field-label">Rooms</span>
              <input
                type="number"
                min={1}
                max={6}
                value={criteria.rooms}
                onChange={(e) =>
                  onChange({ ...criteria, rooms: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </span>
          </label>

          <label className="dock-field">
            <Users size={16} color="#7c3aed" />
            <span style={{ flex: 1 }}>
              <span className="dock-field-label">Adults</span>
              <input
                type="number"
                min={1}
                max={8}
                value={criteria.adults}
                onChange={(e) =>
                  onChange({ ...criteria, adults: Math.max(1, Number(e.target.value) || 1) })
                }
              />
            </span>
          </label>

          <label className="dock-field">
            <Users size={16} color="#94a3b8" />
            <span style={{ flex: 1 }}>
              <span className="dock-field-label">Children</span>
              <input
                type="number"
                min={0}
                max={6}
                value={criteria.children}
                onChange={(e) =>
                  onChange({ ...criteria, children: Math.max(0, Number(e.target.value) || 0) })
                }
              />
            </span>
          </label>

          <button type="submit" className="btn-primary">
            <Search size={15} />
            Search
          </button>
        </form>
      </div>
    </>
  );
}
