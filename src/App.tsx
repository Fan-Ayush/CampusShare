import { FormEvent, ReactNode, type ComponentProps, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookMarked,
  BookOpen,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  ExternalLink,
  FileQuestion,
  FileText,
  Globe2,
  GraduationCap,
  Layers3,
  Library,
  Loader2,
  LogIn,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Upload,
  UserRound,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  createResource,
  deleteResource,
  getCurrentUser,
  getProfile,
  getProfiles,
  getResource,
  getResources,
  login,
  logout,
  register,
  resourceDownloadUrl,
  type Profile,
  type Resource,
  type ResourceType,
} from './services/api';
import './App.css';

const resourceCategories: Array<{ label: ResourceType; icon: typeof FileText; tone: string }> = [
  { label: 'Notes', icon: BookOpen, tone: 'blue' },
  { label: 'PDFs', icon: FileText, tone: 'cyan' },
  { label: 'Presentations', icon: Layers3, tone: 'violet' },
  { label: 'Assignments', icon: FileText, tone: 'amber' },
  { label: 'Question Papers', icon: FileQuestion, tone: 'rose' },
  { label: 'Reference Materials', icon: BookMarked, tone: 'green' },
  { label: 'YouTube Links', icon: Youtube, tone: 'red' },
  { label: 'Educational Website Links', icon: Globe2, tone: 'slate' },
];

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  user: Profile | null;
  status: AuthStatus;
  signIn: (payload: { identifier: string; password: string }) => Promise<void>;
  signUp: (payload: Record<string, string>) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  // Restore the session on load: /api/auth/me succeeds while the Bearer token or
  // the httpOnly cookie is still valid, and returns 401 when it is missing/expired.
  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((profile) => { if (active) { setUser(profile); setStatus('authenticated'); } })
      .catch(() => { if (active) { setUser(null); setStatus('unauthenticated'); } });
    return () => { active = false; };
  }, []);

  const signIn = useCallback(async (payload: { identifier: string; password: string }) => {
    const result = await login(payload);
    setUser(result.user);
    setStatus('authenticated');
  }, []);

  const signUp = useCallback(async (payload: Record<string, string>) => {
    const result = await register(payload);
    setUser(result.user);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logout();
    } finally {
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  return <AuthContext.Provider value={{ user, status, signIn, signUp, signOut }}>{children}</AuthContext.Provider>;
}

function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return context;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="app-shell">
          <Routes>
          <Route element={<SiteLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/resources/:id" element={<ResourceDetailsPage />} />
            <Route path="/people" element={<PeoplePage />} />
            <Route path="/profile/:username" element={<ProfilePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/upload" element={<UploadPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          </Routes>
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}

function SiteLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  return (
    <>
      <header className="site-header">
        <div className="container nav-inner">
          <Link to="/" className="brand" aria-label="CampusShare home">
            <span className="brand-mark"><img src="/CampusShare_Orbit_Logo.png" alt="" /></span>
            <span className="brand-name">Campus<span>Share</span></span>
          </Link>
          <nav className={`main-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Primary navigation">
            <NavLink to="/" end>Home</NavLink>
            <NavLink to="/resources">Explore resources</NavLink>
            <NavLink to="/people">People</NavLink>
            <a href="/#about">About</a>
            <div className="mobile-nav-actions">
              <Link to="/login" className="button button-ghost">Log in</Link>
              <Link to="/register" className="button button-primary">Create account <ArrowRight size={16} /></Link>
            </div>
          </nav>
          <div className="header-actions">
            <Link to="/login" className="button button-ghost">Log in</Link>
            <Link to="/register" className="button button-primary">Get started <ArrowRight size={16} /></Link>
          </div>
          <button className="menu-toggle" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? 'Close menu' : 'Open menu'}>
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </header>
      <main className={isAuthPage ? 'auth-main' : ''}>
        <Outlet />
      </main>
      <Footer />
    </>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Link to="/" className="brand">
            <span className="brand-mark"><img src="/CampusShare_Orbit_Logo.png" alt="" /></span>
            <span className="brand-name">Campus<span>Share</span></span>
          </Link>
          <p>A focused academic space for sharing what you know and finding what you need.</p>
        </div>
        <div className="footer-links">
          <p className="footer-label">Explore</p>
          <Link to="/resources">Resources</Link>
          <Link to="/people">People directory</Link>
          <a href="/#about">About the creator</a>
        </div>
        <div className="footer-links">
          <p className="footer-label">For your campus</p>
          <span>Student resources</span>
          <span>Teacher materials</span>
          <span>Open academic access</span>
        </div>
        <div className="footer-note">
          <div className="footer-orbit"><Sparkles size={18} /></div>
          <p>Built for the people who keep learning moving forward.</p>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© 2026 CampusShare. All rights reserved.</span>
        <span>Created by <a href="/#about">Ayush Nath</a></span>
      </div>
    </footer>
  );
}

function HomePage() {
  const [resources, setResources] = useState<Resource[]>([]);
  const [resourceState, setResourceState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    getResources('?limit=3')
      .then((items) => {
        setResources(items);
        setResourceState('ready');
      })
      .catch(() => setResourceState('error'));
  }, []);

  return (
    <>
      <section className="hero-section">
        <div className="hero-glow hero-glow-one" />
        <div className="hero-glow hero-glow-two" />
        <div className="container hero-grid">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> An academic network for your campus</div>
            <h1>Your campus.<br /><span>Your resources.</span><br />Your learning community.</h1>
            <p className="hero-description">Discover, share, and access academic resources from students and teachers. Notes, assignments, presentations, and more — in one focused place.</p>
            <div className="hero-actions">
              <Link to="/resources" className="button button-primary button-large">Explore resources <ArrowRight size={18} /></Link>
              <Link to="/register" className="button button-outline button-large">Join CampusShare</Link>
            </div>
            <div className="hero-trust"><CheckCircle2 size={16} /><span>Open access to public materials</span><span className="trust-divider" /><ShieldCheck size={16} /><span>Built for students & teachers</span></div>
          </div>
          <div className="hero-visual" aria-label="CampusShare academic sharing illustration">
            <div className="orbit orbit-large" />
            <div className="orbit orbit-small" />
            <div className="visual-card visual-card-main">
              <img src="/CampusShare_Orbit_Logo.png" alt="CampusShare logo" />
              <div className="visual-card-label"><span className="status-pulse" /> Share knowledge. Find momentum.</div>
            </div>
            <div className="floating-card floating-card-top"><div className="floating-icon cyan-icon"><Upload size={17} /></div><div><strong>Share your work</strong><span>Give your notes a wider reach</span></div></div>
            <div className="floating-card floating-card-bottom"><div className="floating-icon blue-icon"><Search size={17} /></div><div><strong>Find what you need</strong><span>Explore by subject & category</span></div></div>
          </div>
        </div>
        <div className="container hero-bottom-line"><span>One place for the work behind every breakthrough.</span><div className="line" /><span className="hero-scroll">Scroll to explore <ChevronDown size={16} /></span></div>
      </section>

      <section className="intro-section section-pad">
        <div className="container intro-grid">
          <div><p className="section-kicker">A better academic rhythm</p><h2>Less searching.<br /><span>More learning.</span></h2></div>
          <div className="intro-copy"><p>CampusShare keeps academic sharing simple and useful. Browse public materials without friction, discover the people behind the work, and build a reliable resource library for your campus.</p><Link to="/resources" className="text-link">Explore the library <ArrowRight size={16} /></Link></div>
        </div>
        <div className="container value-grid">
          <ValueCard icon={Library} number="01" title="Discover" copy="Search a growing library of notes, papers, links, and study materials." />
          <ValueCard icon={Upload} number="02" title="Share" copy="Upload your own academic work and make it useful beyond your desk." />
          <ValueCard icon={Users} number="03" title="Connect" copy="Find students and teachers by the subjects and campus they know best." />
        </div>
      </section>

      <section className="resources-preview section-pad" id="resources-preview">
        <div className="container section-heading-row"><div><p className="section-kicker">From the academic library</p><h2>Featured resources</h2></div><Link to="/resources" className="text-link">View all resources <ArrowRight size={16} /></Link></div>
        <div className="container">
          {resourceState === 'loading' && <StatePanel variant="loading" title="Checking the resource library" />}
          {resourceState === 'error' && <StatePanel variant="error" title="The resource library is not connected yet" copy="Connect the FastAPI service to show real uploads here. No placeholder resources are being displayed." action={<Link to="/resources" className="button button-outline">Open resource explorer</Link>} />}
          {resourceState === 'ready' && resources.length === 0 && <StatePanel variant="empty" title="Your academic library starts here" copy="No public resources have been uploaded yet. Be the first to share something useful with your campus." action={<Link to="/register" className="button button-primary">Create an account <ArrowRight size={16} /></Link>} />}
          {resourceState === 'ready' && resources.length > 0 && <div className="resource-grid">{resources.map((resource) => <ResourceCard key={resource.id} resource={resource} />)}</div>}
        </div>
      </section>

      <section className="category-section section-pad">
        <div className="container section-heading-row"><div><p className="section-kicker">Organized for the way you study</p><h2>Explore by category</h2></div><span className="heading-note">Find your next starting point</span></div>
        <div className="container category-grid">{resourceCategories.map((category) => <Link to={`/resources?type=${encodeURIComponent(category.label)}`} className={`category-card ${category.tone}`} key={category.label}><span className="category-icon"><category.icon size={20} /></span><span>{category.label}</span><ChevronRight size={16} /></Link>)}</div>
      </section>

      <section className="people-callout section-pad">
        <div className="container people-callout-inner"><div className="people-visual"><div className="people-ring ring-one" /><div className="people-ring ring-two" /><div className="avatar-stack"><span>?</span><span>?</span><span>?</span></div><span className="people-orbit-dot dot-one" /><span className="people-orbit-dot dot-two" /></div><div className="people-copy"><p className="section-kicker">The people behind the work</p><h2>Learn from your<br /><span>campus community.</span></h2><p>Find public profiles for students and teachers, see what they have shared, and discover the perspectives that make your campus unique.</p><Link to="/people" className="button button-outline">Browse the people directory <ArrowRight size={16} /></Link></div></div>
      </section>

      <section className="steps-section section-pad"><div className="container"><div className="section-heading-row"><div><p className="section-kicker">Simple by design</p><h2>How CampusShare works</h2></div><span className="heading-note">A clearer path to useful material</span></div><div className="steps-grid"><Step number="01" title="Create your profile" copy="Tell your campus what you study and what you care about." /><Step number="02" title="Share what helps" copy="Upload a resource or link with the context others need." /><Step number="03" title="Keep learning" copy="Discover public materials and people who can move your work forward." /></div></div></section>

      <section className="creator-section section-pad" id="about"><div className="container creator-card"><div className="creator-avatar">AN</div><div className="creator-content"><p className="section-kicker">About the creator</p><h2>Built from a student’s<br /><span>point of view.</span></h2><p>Hi, I'm Ayush Nath, a first-year B.Tech Computer Science Engineering student at B.A. College of Engineering & Technology, Jamshedpur. I created CampusShare with the goal of making academic resources easier to share, discover and access for students and teachers.</p><div className="creator-details"><div><span>Name</span><strong>Ayush Nath</strong></div><div><span>College</span><strong>BACET</strong></div><div><span>Course</span><strong>B.Tech · CSE</strong></div><div><span>Location</span><strong>Jamshedpur, India</strong></div></div></div><div className="creator-spark"><Sparkles size={19} /></div></div></section>
    </>
  );
}

function ValueCard({ icon: Icon, number, title, copy }: { icon: typeof Library; number: string; title: string; copy: string }) {
  return <div className="value-card"><div className="value-top"><span className="number">{number}</span><span className="value-icon"><Icon size={19} /></span></div><h3>{title}</h3><p>{copy}</p></div>;
}

function Step({ number, title, copy }: { number: string; title: string; copy: string }) {
  return <div className="step-card"><span className="step-number">{number}</span><div className="step-line" /><h3>{title}</h3><p>{copy}</p></div>;
}

function ResourcesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('search') || '');
  const [type, setType] = useState(searchParams.get('type') || '');
  const [resources, setResources] = useState<Resource[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('search', query);
    if (type) params.set('resource_type', type);
    setStatus('loading');
    getResources(params.toString() ? `?${params.toString()}` : '')
      .then((items) => { setResources(items); setStatus('ready'); })
      .catch(() => setStatus('error'));
  }, [query, type]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchParams({ ...(query ? { search: query } : {}), ...(type ? { type } : {}) });
  }

  return <PageFrame eyebrow="Resource library" title="Find material that moves you forward." intro="Search public notes, papers, links, and study materials from your campus community." actions={<Link to="/upload" className="button button-primary">Share a resource <Upload size={17} /></Link>}>
    <div className="container explorer-wrap"><form className="explorer-controls" onSubmit={handleSearch}><div className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by title, subject, or keyword" aria-label="Search resources" /></div><div className="select-field"><SlidersHorizontal size={16} /><select value={type} onChange={(event) => setType(event.target.value)} aria-label="Filter by type"><option value="">All categories</option>{resourceCategories.map((category) => <option value={category.label} key={category.label}>{category.label}</option>)}</select><ChevronDown size={15} /></div><button className="button button-primary" type="submit">Search</button></form><div className="explorer-meta"><span>{status === 'ready' ? `${resources.length} public resources` : 'Public resource library'}</span><span className="meta-note"><ShieldCheck size={15} /> Downloads stay open to visitors</span></div>{status === 'loading' && <StatePanel variant="loading" title="Looking through the library" />}{status === 'error' && <StatePanel variant="error" title="We couldn't reach the resource library" copy="The page is ready for the FastAPI backend, but it has not returned data yet." action={<button className="button button-outline" onClick={() => setQuery((current) => current)}>Try again</button>} />}{status === 'ready' && resources.length === 0 && <StatePanel variant="empty" title="No public resources found" copy="Try a different search, or create an account to share the first resource for your campus." action={<Link to="/register" className="button button-primary">Join CampusShare <ArrowRight size={16} /></Link>} />}{status === 'ready' && resources.length > 0 && <div className="resource-grid">{resources.map((resource) => <ResourceCard key={resource.id} resource={resource} />)}</div>}</div>
  </PageFrame>;
}

function ResourceCard({ resource }: { resource: Resource }) {
  const category = resourceCategories.find((item) => item.label === resource.resource_type);
  const Icon = category?.icon || FileText;
  return <article className="resource-card"><div className={`resource-icon ${category?.tone || 'blue'}`}><Icon size={20} /></div><div className="resource-card-body"><div className="resource-card-top"><span className="resource-type">{resource.resource_type}</span>{resource.upload_date && <span className="resource-date"><Clock3 size={13} /> {formatDate(resource.upload_date)}</span>}</div><h3>{resource.title}</h3><p>{resource.description || 'Shared academic material from the CampusShare community.'}</p><div className="resource-tags">{resource.subject && <span>{resource.subject}</span>}{resource.semester && <span>{resource.semester}</span>}{resource.branch_name && <span>{resource.branch_name}</span>}</div><div className="resource-footer"><span>{resource.uploader_name || 'CampusShare contributor'}</span><Link to={`/resources/${resource.id}`} aria-label={`View ${resource.title}`}><ArrowUpRightIcon size={17} /></Link></div></div></article>;
}

function ArrowUpRightIcon(props: ComponentProps<typeof ArrowRight>) {
  return <ArrowRight {...props} className="arrow-up-right" />;
}

function PeoplePage() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');

  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('search', query);
    if (role) params.set('account_type', role);
    getProfiles(params.toString() ? `?${params.toString()}` : '')
      .then((items) => { setProfiles(items); setStatus('ready'); })
      .catch(() => setStatus('error'));
  }, [query, role]);

  return <PageFrame eyebrow="People directory" title="Meet the people behind the learning." intro="Explore public student and teacher profiles from your academic community." actions={<Link to="/register" className="button button-primary">Create your profile <ArrowRight size={17} /></Link>}><div className="container explorer-wrap"><div className="explorer-controls"><div className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name or username" aria-label="Search people" /></div><div className="select-field"><UserRound size={16} /><select value={role} onChange={(event) => setRole(event.target.value)} aria-label="Filter by role"><option value="">Students & teachers</option><option value="Student">Students</option><option value="Teacher">Teachers</option></select><ChevronDown size={15} /></div></div><div className="explorer-meta"><span>{status === 'ready' ? `${profiles.length} public profiles` : 'Public people directory'}</span><span className="meta-note"><ShieldCheck size={15} /> Profiles are public by design</span></div>{status === 'loading' && <StatePanel variant="loading" title="Loading the people directory" />}{status === 'error' && <StatePanel variant="error" title="The people directory is not connected yet" copy="Connect the FastAPI service to show real student and teacher profiles. No placeholder users are being displayed." />}{status === 'ready' && profiles.length === 0 && <StatePanel variant="empty" title="No public profiles yet" copy="When students and teachers join, their public academic profiles will appear here." action={<Link to="/register" className="button button-primary">Be the first to join <ArrowRight size={16} /></Link>} />}{status === 'ready' && profiles.length > 0 && <div className="profiles-grid">{profiles.map((profile) => <ProfileCard profile={profile} key={profile.id} />)}</div>}</div></PageFrame>;
}

function ProfileCard({ profile }: { profile: Profile }) {
  return <Link to={`/profile/${profile.username}`} className="profile-card"><Avatar profile={profile} size="large" /><div className="profile-card-content"><span className="profile-role">{profile.account_type}</span><h3>{profile.display_name}</h3><p>@{profile.username}</p><div className="profile-meta">{profile.college_name && <span>{profile.college_name}</span>}{profile.branch_name && <span>{profile.branch_name}</span>}</div><div className="rating-line"><Star size={14} fill="currentColor" />{profile.average_rating ? `${profile.average_rating.toFixed(1)} / 10` : 'Not rated yet'}</div></div><ChevronRight className="profile-arrow" size={18} /></Link>;
}

function ProfilePage() {
  const { username = '' } = useParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => { getProfile(username).then((item) => { setProfile(item); setStatus('ready'); }).catch(() => setStatus('error')); }, [username]);
  if (status === 'loading') return <PageFrame eyebrow="Public profile" title="Loading profile" intro="Fetching this public profile from the academic directory."><div className="container narrow-state"><StatePanel variant="loading" title="Loading profile" /></div></PageFrame>;
  if (status === 'error' || !profile) return <PageFrame eyebrow="Public profile" title="Profile unavailable" intro="This profile could not be loaded from the connected backend."><div className="container narrow-state"><StatePanel variant="error" title="We couldn't load this profile" copy="The profile may not exist yet, or the FastAPI service may not be connected." action={<Link to="/people" className="button button-outline">Back to people</Link>} /></div></PageFrame>;
  return <PageFrame eyebrow="Public profile" title={profile.display_name} intro={`@${profile.username} · ${profile.account_type}`}><div className="container profile-detail"><div className="profile-detail-head"><Avatar profile={profile} size="hero" /><div><span className="profile-role">{profile.account_type}</span><h2>{profile.display_name}</h2><p>@{profile.username}</p><div className="profile-location">{profile.college_name || 'College not listed'}{profile.branch_name ? ` · ${profile.branch_name}` : ''}</div></div><div className="profile-rating"><Star size={18} fill="currentColor" /><strong>{profile.average_rating ? profile.average_rating.toFixed(1) : '—'}</strong><span>{profile.average_rating ? '/ 10 average rating' : 'Not rated yet'}</span></div></div><div className="profile-detail-grid"><section className="detail-panel"><p className="section-kicker">About</p><h3>Academic profile</h3><p>{profile.bio || 'This user has not added a bio yet.'}</p><div className="profile-facts"><div><span>Account type</span><strong>{profile.account_type}</strong></div><div><span>College</span><strong>{profile.college_name || 'Not listed'}</strong></div><div><span>Branch</span><strong>{profile.branch_name || 'Not listed'}</strong></div>{profile.account_type === 'Student' && <div><span>Semester</span><strong>{profile.semester || 'Not listed'}</strong></div>}</div></section><section className="detail-panel"><p className="section-kicker">Shared materials</p><h3>Public resources</h3><StatePanel variant="empty" title="No materials uploaded yet" copy="This user hasn't uploaded any materials yet." /></section></div></div></PageFrame>;
}

function ResourceDetailsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [resource, setResource] = useState<Resource | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');
  useEffect(() => { getResource(id).then((item) => { setResource(item); setStatus('ready'); }).catch(() => setStatus('error')); }, [id]);
  async function handleDelete() {
    if (!resource) return;
    if (!window.confirm('Delete this resource permanently? This cannot be undone.')) return;
    setDeleting(true);
    setActionError('');
    try {
      await deleteResource(resource.id);
      navigate('/resources');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'We could not delete this resource.');
      setDeleting(false);
    }
  }
  if (status === 'loading') return <PageFrame eyebrow="Resource details" title="Loading resource" intro="Fetching this resource from the academic library."><div className="container narrow-state"><StatePanel variant="loading" title="Loading resource" /></div></PageFrame>;
  if (status === 'error' || !resource) return <PageFrame eyebrow="Resource details" title="Resource unavailable" intro="This resource could not be loaded from the connected backend."><div className="container narrow-state"><StatePanel variant="error" title="We couldn't load this resource" copy="The resource may not exist yet, or the FastAPI service may not be connected." action={<Link to="/resources" className="button button-outline">Back to resources</Link>} /></div></PageFrame>;
  const canManage = !!user && (resource.uploader_username === user.username || user.account_type === 'Admin');
  return <PageFrame eyebrow={resource.resource_type} title={resource.title} intro={resource.description || 'Academic material shared with the CampusShare community.'}><div className="container detail-resource"><div className="detail-resource-meta"><span>{resource.subject || 'Subject not listed'}</span><span>{resource.college_name || 'College not listed'}</span><span>{resource.branch_name || 'Branch not listed'}</span>{resource.semester && <span>{resource.semester}</span>}</div><div className="detail-resource-actions">{resource.external_url ? <a className="button button-primary" href={resource.external_url} target="_blank" rel="noreferrer">Open external resource <ExternalLink size={16} /></a> : <a className="button button-primary" href={resourceDownloadUrl(resource.id)}><Download size={16} /> Download resource</a>}{canManage && <button type="button" className="button button-outline" onClick={handleDelete} disabled={deleting}>{deleting ? <Loader2 className="spin" size={16} /> : null} {deleting ? 'Deleting...' : 'Delete resource'}</button>}<Link to="/resources" className="button button-outline">Back to library</Link></div>{actionError && <FormMessage>{actionError}</FormMessage>}<div className="detail-resource-note"><ShieldCheck size={17} /><span>Public materials are available to visitors without an account.</span></div></div></PageFrame>;
}

function LoginPage() {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState('');
  async function handleSubmit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setStatus('loading'); setMessage(''); try { await signIn({ identifier, password }); navigate('/dashboard'); } catch (error) { setStatus('error'); setMessage(error instanceof Error ? error.message : 'We could not sign you in.'); } }
  return <AuthLayout eyebrow="Welcome back" title="Keep your learning moving." copy="Sign in to manage your profile, share resources, and return to your academic workspace."><form className="auth-form" onSubmit={handleSubmit}><FormField label="Email or username" value={identifier} onChange={setIdentifier} placeholder="you@campus.edu" required /><div className="form-field"><label htmlFor="password">Password</label><div className="password-field"><input id="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required /><button type="button" onClick={() => setShowPassword((show) => !show)}>{showPassword ? 'Hide' : 'Show'}</button></div></div><label className="check-row"><input type="checkbox" /> <span>Keep me signed in</span></label>{message && <FormMessage>{message}</FormMessage>}<button className="button button-primary button-full" disabled={status === 'loading'}>{status === 'loading' ? <Loader2 className="spin" size={17} /> : <LogIn size={17} />} {status === 'loading' ? 'Signing in...' : 'Sign in'}</button><p className="auth-switch">New to CampusShare? <Link to="/register">Create an account</Link></p></form></AuthLayout>;
}

function RegisterPage() {
  const navigate = useNavigate();
  const { signUp } = useAuth();
  const [role, setRole] = useState<'Student' | 'Teacher'>('Student');
  const [form, setForm] = useState({ email: '', display_name: '', username: '', password: '', confirm_password: '', college_name: '', branch_name: '', semester: '' });
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState('');
  function updateField(field: keyof typeof form, value: string) { setForm((current) => ({ ...current, [field]: value })); }
  async function handleSubmit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (form.password !== form.confirm_password) { setStatus('error'); setMessage('Passwords do not match.'); return; } setStatus('loading'); setMessage(''); try { await signUp({ ...form, account_type: role }); navigate('/dashboard'); } catch (error) { setStatus('error'); setMessage(error instanceof Error ? error.message : 'We could not create your account.'); } }
  return <AuthLayout eyebrow="Join the community" title="Make your knowledge easier to find." copy="Create a focused academic profile for your campus. You can add a bio and profile picture later."><form className="auth-form register-form" onSubmit={handleSubmit}><div className="role-toggle"><button type="button" className={role === 'Student' ? 'active' : ''} onClick={() => setRole('Student')}><GraduationCap size={17} /> Student</button><button type="button" className={role === 'Teacher' ? 'active' : ''} onClick={() => setRole('Teacher')}><BriefcaseBusiness size={17} /> Teacher</button></div><div className="form-grid"><FormField label="Display name" value={form.display_name} onChange={(value) => updateField('display_name', value)} placeholder="Your name" required /><FormField label="Username" value={form.username} onChange={(value) => updateField('username', value)} placeholder="your-username" required /><FormField label="Email address" value={form.email} onChange={(value) => updateField('email', value)} placeholder="you@campus.edu" type="email" required /><FormField label="College name" value={form.college_name} onChange={(value) => updateField('college_name', value)} placeholder="Your college" required /><FormField label="Branch name" value={form.branch_name} onChange={(value) => updateField('branch_name', value)} placeholder="Computer Science" required /><FormField label="Password" value={form.password} onChange={(value) => updateField('password', value)} placeholder="Create a password" type="password" required /><FormField label="Confirm password" value={form.confirm_password} onChange={(value) => updateField('confirm_password', value)} placeholder="Repeat your password" type="password" required />{role === 'Student' && <div className="form-field"><label htmlFor="semester">Semester</label><select id="semester" value={form.semester} onChange={(event) => updateField('semester', event.target.value)} required><option value="">Select semester</option>{Array.from({ length: 8 }, (_, index) => <option value={`Semester ${index + 1}`} key={index}>Semester {index + 1}</option>)}</select></div>}</div>{message && <FormMessage>{message}</FormMessage>}<button className="button button-primary button-full" disabled={status === 'loading'}>{status === 'loading' ? <Loader2 className="spin" size={17} /> : <ArrowRight size={17} />} {status === 'loading' ? 'Creating account...' : 'Create account'}</button><p className="form-disclaimer">By continuing, you agree to use CampusShare for genuine academic sharing.</p><p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p></form></AuthLayout>;
}

function FormField({ label, value, onChange, placeholder, type = 'text', required = false }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; type?: string; required?: boolean }) {
  return <div className="form-field"><label>{label}</label><input type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} required={required} /></div>;
}

function FormMessage({ children }: { children: ReactNode }) { return <div className="form-message"><span>!</span>{children}</div>; }

function AuthLayout({ eyebrow, title, copy, children }: { eyebrow: string; title: string; copy: string; children: ReactNode }) {
  return <div className="auth-page"><div className="auth-visual"><div className="auth-visual-bg" /><Link to="/" className="brand auth-brand"><span className="brand-mark"><img src="/CampusShare_Orbit_Logo.png" alt="" /></span><span className="brand-name">Campus<span>Share</span></span></Link><div className="auth-visual-copy"><p className="section-kicker">A shared academic space</p><h2>What you know<br /><span>can take someone further.</span></h2><p>CampusShare is where useful academic work gets a longer life.</p></div><div className="auth-visual-footer"><ShieldCheck size={16} /> Public resources stay open to learners</div></div><div className="auth-panel"><div className="auth-panel-inner"><p className="section-kicker">{eyebrow}</p><h1>{title}</h1><p className="auth-copy">{copy}</p>{children}</div></div></div>;
}

function DashboardPage() {
  const navigate = useNavigate();
  const { user, status, signOut } = useAuth();
  const actions = <Link to="/upload" className="button button-primary">Upload resource <Upload size={17} /></Link>;

  async function handleSignOut() { await signOut(); navigate('/login'); }

  if (status === 'loading') {
    return <PageFrame eyebrow="Your workspace" title="Your academic dashboard." intro="A private place to manage your profile and shared materials." actions={actions}><div className="container protected-layout"><StatePanel variant="loading" title="Loading your dashboard" copy="Checking your session with the CampusShare service." /></div></PageFrame>;
  }

  if (status !== 'authenticated' || !user) {
    return <PageFrame eyebrow="Your workspace" title="Your academic dashboard." intro="A private place to manage your profile and shared materials." actions={actions}><div className="container protected-layout"><StatePanel variant="error" title="Sign in to open your dashboard" copy="Your dashboard will show your profile details, uploaded materials, and account actions once you are signed in." action={<Link to="/login" className="button button-primary">Sign in <LogIn size={16} /></Link>} /><div className="dashboard-preview-grid"><div className="preview-card"><UserRound size={19} /><span>Profile summary</span><small>Available after sign in</small></div><div className="preview-card"><BookOpen size={19} /><span>My uploaded materials</span><small>Available after sign in</small></div><div className="preview-card"><Settings size={19} /><span>Account settings</span><small>Available after sign in</small></div></div></div></PageFrame>;
  }

  return <PageFrame eyebrow="Your workspace" title="Your academic dashboard." intro="A private place to manage your profile and shared materials." actions={actions}><div className="container protected-layout"><div className="dashboard-preview-grid"><div className="preview-card"><UserRound size={19} /><span>{user.display_name}</span><small>@{user.username} · {user.account_type}</small></div><div className="preview-card"><GraduationCap size={19} /><span>{user.college_name || 'College not listed'}</span><small>{user.branch_name || 'Branch not listed'}</small></div><div className="preview-card"><BookOpen size={19} /><span>{user.semester || 'Semester not listed'}</span><small>{user.bio || 'No bio added yet'}</small></div></div><div className="state-action"><button type="button" className="button button-outline" onClick={handleSignOut}>Sign out <LogIn size={16} /></button></div></div></PageFrame>;
}

function UploadPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ title: '', subject: '', college_name: '', branch_name: '', semester: '', resource_type: '', description: '' });
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  function updateField(field: keyof typeof form, value: string) { setForm((current) => ({ ...current, [field]: value })); }
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    if (!user) { setStatus('error'); setMessage('Sign in to upload a resource.'); return; }
    if (!form.resource_type) { setStatus('error'); setMessage('Select a resource type.'); return; }
    if (!file) { setStatus('error'); setMessage('Choose a file to upload.'); return; }
    setStatus('loading');
    try {
      const created = await createResource({ ...form, resource_type: form.resource_type as ResourceType, file });
      setStatus('idle');
      navigate(`/resources/${created.id}`);
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'We could not upload this resource.');
    }
  }
  return <PageFrame eyebrow="Share knowledge" title="Upload an academic resource." intro="Give your notes, papers, links, and study materials a useful second life." actions={<Link to="/resources" className="button button-outline">Browse resources <Search size={17} /></Link>}><div className="container upload-layout"><form className="upload-form" onSubmit={handleSubmit}><div className="form-grid"><FormField label="Resource title" value={form.title} onChange={(value) => updateField('title', value)} placeholder="e.g. Data Structures revision notes" required /><FormField label="Subject" value={form.subject} onChange={(value) => updateField('subject', value)} placeholder="e.g. Data Structures" required /><FormField label="College name" value={form.college_name} onChange={(value) => updateField('college_name', value)} placeholder="Your college" required /><FormField label="Branch name" value={form.branch_name} onChange={(value) => updateField('branch_name', value)} placeholder="Computer Science" required /><div className="form-field"><label>Semester</label><select value={form.semester} onChange={(event) => updateField('semester', event.target.value)}><option value="">Select semester</option>{Array.from({ length: 8 }, (_, index) => <option key={index}>Semester {index + 1}</option>)}</select></div><div className="form-field"><label>Resource type</label><select value={form.resource_type} onChange={(event) => updateField('resource_type', event.target.value)}><option value="">Select category</option>{resourceCategories.map((category) => <option key={category.label}>{category.label}</option>)}</select></div></div><div className="form-field"><label>Description</label><textarea value={form.description} onChange={(event) => updateField('description', event.target.value)} placeholder="Add context that will help someone decide if this resource is right for them." rows={5} /></div><div className={`upload-dropzone${dragging ? ' is-dragging' : ''}`} onClick={() => fileInputRef.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragEnter={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); setFile(event.dataTransfer.files?.[0] ?? null); }}><Upload size={22} /><strong>{file ? file.name : 'Drop a file here or choose one'}</strong><span>{file ? `${(file.size / 1048576).toFixed(2)} MB · click to replace` : 'PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, or TXT · Max 25 MB'}</span><button type="button" className="button button-outline" onClick={(event) => { event.stopPropagation(); fileInputRef.current?.click(); }}>Choose file</button><input ref={fileInputRef} type="file" hidden accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></div>{message && <FormMessage>{message}</FormMessage>}<button className="button button-primary" disabled={status === 'loading'}>{status === 'loading' ? <Loader2 className="spin" size={17} /> : <ArrowRight size={16} />} {status === 'loading' ? 'Saving...' : 'Save resource'}</button></form><aside className="upload-aside"><div className="aside-icon"><ShieldCheck size={20} /></div><h3>Share with care</h3><p>Only authenticated students and teachers can upload. Your backend will validate ownership, file type, size, and access permissions.</p><div className="aside-rule" /><span><CheckCircle2 size={15} /> Public by default</span><span><CheckCircle2 size={15} /> External links supported</span><span><CheckCircle2 size={15} /> You can edit or remove later</span></aside></div></PageFrame>;
}

function AdminPage() {
  return <PageFrame eyebrow="Administration" title="Keep your campus library healthy." intro="A protected workspace for managing users, resources, academic structure, and reports."><div className="container protected-layout"><StatePanel variant="error" title="Admin access is protected" copy="Admin accounts are created separately by the backend. Sign in with an authorized admin session to view real platform statistics and management tools." action={<Link to="/login" className="button button-primary">Admin sign in <LogIn size={16} /></Link>} /><div className="admin-nav-preview"><div className="admin-side-preview">{['Dashboard', 'User management', 'Resource management', 'Colleges', 'Branches', 'Subjects', 'Reports', 'Settings'].map((item, index) => <span className={index === 0 ? 'active' : ''} key={item}>{index === 0 ? <BarChart3 size={16} /> : index === 6 ? <ShieldCheck size={16} /> : <Layers3 size={16} />}{item}</span>)}</div><div className="admin-main-preview"><div className="skeleton-title" /><div className="skeleton-row"><span /><span /><span /></div><div className="skeleton-table" /></div></div></div></PageFrame>;
}

function PageFrame({ eyebrow, title, intro, actions, children }: { eyebrow: string; title: string; intro: string; actions?: ReactNode; children: ReactNode }) {
  return <><section className="page-hero"><div className="page-hero-grid" /><div className="container page-hero-inner"><div><p className="section-kicker">{eyebrow}</p><h1>{title}</h1><p>{intro}</p></div>{actions && <div className="page-hero-action">{actions}</div>}</div></section>{children}</>;
}

function StatePanel({ variant, title, copy, action }: { variant: 'loading' | 'empty' | 'error'; title: string; copy?: string; action?: ReactNode }) {
  const Icon = variant === 'loading' ? Loader2 : variant === 'empty' ? Library : ShieldCheck;
  return <div className={`state-panel ${variant}`}><span className="state-icon"><Icon size={20} className={variant === 'loading' ? 'spin' : ''} /></span><h3>{title}</h3>{copy && <p>{copy}</p>}{action && <div className="state-action">{action}</div>}</div>;
}

function Avatar({ profile, size }: { profile: Profile; size: 'large' | 'hero' }) {
  const initials = profile.display_name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  return <div className={`avatar avatar-${size}`}>{profile.profile_picture ? <img src={profile.profile_picture} alt={profile.display_name} /> : initials}</div>;
}

function NotFoundPage() {
  return <PageFrame eyebrow="404" title="This page wandered off." intro="The page you are looking for does not exist, but the academic library is still open."><div className="container narrow-state"><StatePanel variant="empty" title="Let's get you back on track" action={<Link to="/" className="button button-primary">Return home <ArrowRight size={16} /></Link>} /></div></PageFrame>;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(date));
}

export default App;
