import {
  Bot,
  Briefcase,
  Compass,
  Heart,
  Home,
  ShieldCheck
} from 'lucide-react';

export type NavTab =
  | 'dashboard'
  | 'activities'
  | 'saved'
  | 'bookings'
  | 'admin'
  | 'copilot';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  pendingReviewsCount: number;
  bookingsCount: number;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  pendingReviewsCount,
  bookingsCount
}: SidebarProps) {
  const items: Array<{
    id: NavTab;
    label: string;
    icon: JSX.Element;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Hotels & Search', icon: <Home size={16} /> },
    { id: 'copilot', label: 'Agent Copilot', icon: <Bot size={16} /> },
    { id: 'activities', label: 'Flights & Activities', icon: <Compass size={16} /> },
    { id: 'saved', label: 'Saved Offers', icon: <Heart size={16} /> },
    {
      id: 'bookings',
      label: 'My Bookings',
      icon: <Briefcase size={16} />,
      badge: bookingsCount
    },
    {
      id: 'admin',
      label: 'Admin Review',
      icon: <ShieldCheck size={16} />,
      badge: pendingReviewsCount
    }
  ];

  return (
    <aside className="sidebar">
      <div className="brand-lockup">
        <div className="brand-arc" />
        <div className="brand-title">
          TBO <span>NEXUS</span>
        </div>
        <div className="brand-sub">Inventory Intelligence</div>
      </div>

      <nav className="nav-list" aria-label="Main navigation">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
          >
            <span className="nav-item-left">
              {item.icon}
              <span className="nav-item-label">{item.label}</span>
            </span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span className="nav-badge">{item.badge}</span>
            )}
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div>Suppliers online: 3</div>
        <div>Hotelbeds · WebBeds · DidaTravel</div>
      </div>
    </aside>
  );
}
