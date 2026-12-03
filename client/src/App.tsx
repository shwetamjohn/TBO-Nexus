import { useCallback, useEffect, useState } from 'react';
import { Bell, Filter, Search } from 'lucide-react';
import type {
  BookingRecord,
  CanonicalProperty,
  InventoryMetrics,
  StandardizedOffer,
  TravelAddOn
} from '../../shared/types.js';
import { api } from './api/client.js';
import { ActivitiesView } from './components/ActivitiesView.js';
import { AdminPortal } from './components/AdminPortal.js';
import { BookingsView } from './components/BookingsView.js';
import { CopilotPanel } from './components/CopilotPanel.js';
import { HeroSearch, type SearchCriteria } from './components/HeroSearch.js';
import { HotelCard } from './components/HotelCard.js';
import { RevalidateModal } from './components/RevalidateModal.js';
import { SavedOffersView } from './components/SavedOffersView.js';
import { Sidebar, type NavTab } from './components/Sidebar.js';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [criteria, setCriteria] = useState<SearchCriteria>({
    city: 'Dubai',
    checkIn: '2026-12-15',
    checkOut: '2026-12-18',
    rooms: 1,
    adults: 2,
    children: 0
  });
  const [queryText, setQueryText] = useState('');
  const [sortBy, setSortBy] = useState('lowest_price');
  const [showFilters, setShowFilters] = useState(false);
  const [minStars, setMinStars] = useState(0);
  const [freeCancelOnly, setFreeCancelOnly] = useState(false);
  const [mealPlan, setMealPlan] = useState('ALL');

  const [destinations, setDestinations] = useState<string[]>(['Dubai', 'Abu Dhabi', 'Singapore']);
  const [properties, setProperties] = useState<CanonicalProperty[]>([]);
  const [loadingHotels, setLoadingHotels] = useState(true);

  const [savedItems, setSavedItems] = useState<
    Array<{ property: CanonicalProperty; offer: StandardizedOffer }>
  >([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [addOns, setAddOns] = useState<TravelAddOn[]>([]);
  const [metrics, setMetrics] = useState<InventoryMetrics | null>(null);

  const [selectedForReval, setSelectedForReval] = useState<{
    property: CanonicalProperty;
    offer: StandardizedOffer;
  } | null>(null);
  const [bookingToast, setBookingToast] = useState('');
  const [copilotPrompt, setCopilotPrompt] = useState<string | undefined>();

  const loadHotels = useCallback(async () => {
    setLoadingHotels(true);
    try {
      const data = await api.searchHotels({
        city: criteria.city,
        q: queryText,
        sortBy,
        minStars,
        freeCancelOnly,
        mealPlan
      });
      setProperties(data.properties);
      if (data.destinations.length > 0) setDestinations(data.destinations);
    } finally {
      setLoadingHotels(false);
    }
  }, [criteria.city, queryText, sortBy, minStars, freeCancelOnly, mealPlan]);

  const loadWorkspaceMeta = useCallback(async () => {
    const [savedRes, bookingsRes, addOnsRes, metricsRes] = await Promise.all([
      api.getSavedOffers(),
      api.getBookings(),
      api.getAddOns(),
      api.getAdminMetrics()
    ]);
    setSavedItems(savedRes.items);
    setSavedIds(new Set(savedRes.items.map((item) => item.offer.offerId)));
    setBookings(bookingsRes.bookings);
    setAddOns(addOnsRes.addOns);
    setMetrics(metricsRes);
  }, []);

  useEffect(() => {
    void loadHotels();
  }, [loadHotels]);

  useEffect(() => {
    void loadWorkspaceMeta();
  }, [loadWorkspaceMeta]);

  const handleToggleSave = async (offerId: string) => {
    await api.toggleSavedOffer(offerId);
    await loadWorkspaceMeta();
  };

  const handleBooked = async (booking: BookingRecord) => {
    setSelectedForReval(null);
    setBookingToast(
      `Booking confirmed (${booking.bookingId}) · Voucher ${booking.voucherCode} issued via ${booking.supplier}.`
    );
    await Promise.all([loadHotels(), loadWorkspaceMeta()]);
    setActiveTab('bookings');
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pendingReviewsCount={metrics?.pendingReviewsCount ?? 0}
        bookingsCount={bookings.length}
      />

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Search hotels, districts, or suppliers..."
              value={queryText}
              onChange={(e) => {
                setQueryText(e.target.value);
                if (activeTab !== 'dashboard') setActiveTab('dashboard');
              }}
            />
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              title="Pending match reviews"
              onClick={() => setActiveTab('admin')}
            >
              <Bell size={16} />
              {(metrics?.pendingReviewsCount ?? 0) > 0 && <span className="notif-dot" />}
            </button>
            <div className="user-pill">
              <div className="avatar-circle">JD</div>
              <span>Jane Doe</span>
            </div>
          </div>
        </header>

        {bookingToast && (
          <div
            style={{
              background: '#ecfdf5',
              borderBottom: '1px solid #a7f3d0',
              color: '#065f46',
              padding: '10px 28px',
              fontSize: 13,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}
          >
            <span>{bookingToast}</span>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '3px 8px', fontSize: 11.5 }}
              onClick={() => setBookingToast('')}
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <>
            <HeroSearch
              criteria={criteria}
              destinations={destinations}
              onChange={setCriteria}
              onSubmit={() => void loadHotels()}
            />

            <section className="page-body">
              <div className="results-toolbar">
                <div className="results-heading">
                  Search Results{' '}
                  <span>
                    ({properties.length} {properties.length === 1 ? 'Hotel' : 'Hotels'})
                  </span>
                </div>

                <div className="toolbar-controls">
                  <select
                    className="select-pill"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort results"
                  >
                    <option value="lowest_price">Sort by: Lowest Price</option>
                    <option value="best_value">Sort by: Best Value</option>
                    <option value="star_rating">Sort by: Star Rating</option>
                    <option value="suppliers_count">Sort by: Most Suppliers</option>
                  </select>

                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowFilters((v) => !v)}
                  >
                    <Filter size={14} /> Filter
                  </button>
                </div>
              </div>

              {showFilters && (
                <div className="filter-drawer">
                  <label>
                    Min Stars:{' '}
                    <select
                      className="select-pill"
                      value={minStars}
                      onChange={(e) => setMinStars(Number(e.target.value))}
                    >
                      <option value={0}>Any</option>
                      <option value={3}>3★ &amp; up</option>
                      <option value={4}>4★ &amp; up</option>
                      <option value={5}>5★ only</option>
                    </select>
                  </label>

                  <label>
                    Meal Plan:{' '}
                    <select
                      className="select-pill"
                      value={mealPlan}
                      onChange={(e) => setMealPlan(e.target.value)}
                    >
                      <option value="ALL">All Plans</option>
                      <option value="BB">Breakfast Included (BB)</option>
                      <option value="RO">Room Only (RO)</option>
                      <option value="HB">Half Board (HB)</option>
                    </select>
                  </label>

                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={freeCancelOnly}
                      onChange={(e) => setFreeCancelOnly(e.target.checked)}
                    />
                    Free cancellation only
                  </label>
                </div>
              )}

              {loadingHotels ? (
                <div className="hotel-card">Loading unified supplier inventory...</div>
              ) : properties.length === 0 ? (
                <div className="hotel-card">
                  No canonical properties matched your filters. Try clearing filters or switching destination.
                </div>
              ) : (
                properties.map((prop, index) => (
                  <HotelCard
                    key={prop.canonicalId}
                    property={prop}
                    defaultExpanded={index === 0}
                    savedOfferIds={savedIds}
                    onToggleSave={handleToggleSave}
                    onSelectOffer={(property, offer) =>
                      setSelectedForReval({ property, offer })
                    }
                  />
                ))
              )}
            </section>
          </>
        )}

        {activeTab === 'activities' && (
          <ActivitiesView
            addOns={addOns}
            onAskCopilot={(prompt) => {
              setCopilotPrompt(prompt);
              setActiveTab('copilot');
            }}
          />
        )}

        {activeTab === 'saved' && (
          <SavedOffersView
            items={savedItems}
            onSelectOffer={(property, offer) => setSelectedForReval({ property, offer })}
            onRemoveSaved={handleToggleSave}
          />
        )}

        {activeTab === 'bookings' && (
          <BookingsView
            bookings={bookings}
            onRefresh={() => void loadWorkspaceMeta()}
            onOpenCopilotWithPrompt={(prompt) => {
              setCopilotPrompt(prompt);
              setActiveTab('copilot');
            }}
          />
        )}

        {activeTab === 'admin' && (
          <AdminPortal
            onInventoryUpdated={() => {
              void loadHotels();
              void loadWorkspaceMeta();
            }}
          />
        )}

        {activeTab === 'copilot' && (
          <CopilotPanel
            initialPrompt={copilotPrompt}
            onActionExecuted={() => {
              void loadWorkspaceMeta();
              void loadHotels();
            }}
          />
        )}
      </main>

      {selectedForReval && (
        <RevalidateModal
          property={selectedForReval.property}
          offer={selectedForReval.offer}
          criteria={criteria}
          onClose={() => setSelectedForReval(null)}
          onBooked={handleBooked}
        />
      )}
    </div>
  );
}
export default App;
