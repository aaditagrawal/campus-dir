# Contributing to MIT Manipal Campus Directory

Thank you for your interest in contributing to the MIT Manipal Campus Directory! This comprehensive guide covers both **data contributions** (most common) and **code contributions** to help maintain and improve this essential resource for the MIT Manipal community.

## 📋 Table of Contents

- [Quick Start](#quick-start)
- [Data Contributions](#data-contributions)
- [Code Contributions](#code-contributions)
- [Development Setup](#development-setup)
- [Project Architecture](#project-architecture)
- [Data Structure Reference](#data-structure-reference)
- [Code Guidelines](#code-guidelines)
- [Tools Section](#tools-section)
- [Testing & Quality](#testing--quality)
- [Pull Request Process](#pull-request-process)
- [Issue Reporting](#issue-reporting)

## ⚡ Quick Start

### For Data Updates (No Coding Required)

1. **Fork the repository** on GitHub
2. **Edit JSON files** in `src/data/` directly on GitHub
3. **Submit a Pull Request** with your changes

### For Code Changes

1. **Set up development environment** (see [Development Setup](#development-setup))
2. **Create a feature branch**
3. **Make your changes** and test them
4. **Submit a Pull Request**

## 📊 Data Contributions

Data contributions are the most common and impactful way to help! Keeping campus information current and accurate is crucial for students.

### 🍽️ Restaurants (`src/data/restaurants.json`)

**What to Update:**

- **Contact numbers** - Add missing or update changed phone numbers
- **Business hours** - Add opening/closing times for each day of the week
- **Delivery fees** - Update delivery and packaging costs
- **Addresses** - Add or update location information
- **New restaurants** - Add newly opened establishments
- **Status changes** - Mark closed restaurants or update service status

**Data Structure:**

```json
[
  {
    "name": "Restaurant Name",
    "phones": ["+91 XXXXX XXXXX"],
    "deliveryFee": "₹50",
    "packagingFee": "₹10",
    "address": "Location description",
    "hours": [
      { "day": 0, "open": "09:00", "close": "22:00" },
      { "day": 1, "open": "09:00", "close": "22:00" },
      { "day": 2, "open": "09:00", "close": "22:00" },
      { "day": 3, "open": "09:00", "close": "22:00" },
      { "day": 4, "open": "09:00", "close": "22:00" },
      { "day": 5, "open": "09:00", "close": "22:00" },
      { "day": 6, "open": "09:00", "close": "22:00" }
    ]
  }
]
```

**Day Numbers:** 0 = Sunday, 1 = Monday, ..., 6 = Saturday

### 🏠 Hostels (`src/data/hostels.json`)

**What to Update:**

- **Warden details** - Update names, phone numbers, emails, designations
- **Reception contacts** - Update main hostel phone numbers and emails
- **New hostels** - Add information for new hostel blocks
- **Contact changes** - Update when wardens or contacts change
- **Block information** - Update campus, address, or email changes

**Data Structure:**

```json
[
  {
    "block": "Block Name",
    "campus": "T & M Campus Hostels",
    "address": "MAHE, Manipal - 576104",
    "receptionPhone": "0820 XXXXXXX",
    "email": "hbX.mit@manipal.edu",
    "wardens": [
      {
        "name": "Warden Full Name",
        "designation": "Position/Department",
        "officePhone": "0820 XXXXXXX",
        "mobiles": ["XXXXXXXXXX"],
        "email": "warden@manipal.edu"
      }
    ]
  }
]
```

### 🚑 Emergency Services (`src/data/emergency.json`)

**What to Update:**

- **Clinic contacts** - Update student clinic phone numbers and hours
- **Ambulance services** - Update emergency medical contacts
- **Security numbers** - Update campus security contacts
- **New emergency services** - Add new emergency resources
- **Service notes** - Update additional information or instructions

**Data Structure:**

```json
[
  {
    "name": "Service Name",
    "phones": ["Emergency Number"],
    "address": "Location",
    "notes": "Additional information",
    "accent": "red"
  }
]
```

### 🚗 Travel Services (`src/data/travel.json`)

**What to Update:**

- **Auto rickshaw stands** - Update contact numbers and locations
- **Cab services** - Add/update taxi company contacts
- **New transport options** - Add new transportation services
- **Service notes** - Update availability or special instructions

**Data Structure:**

```json
{
  "autos": [
    {
      "name": "Auto Stand Name",
      "phones": ["Contact Number"],
      "notes": "Additional information"
    }
  ],
  "cabs": [
    {
      "name": "Cab Service Name",
      "phones": ["Contact Number"],
      "notes": "Additional information"
    }
  ]
}
```

### 🔧 General Services (`src/data/services.json`)

**What to Update:**

- **Laundry services** - Update contact numbers and locations
- **Printing/Xerox shops** - Add/update printing service contacts
- **New service providers** - Add newly opened service establishments
- **Service changes** - Update when services or contacts change

**Data Structure:**

```json
{
  "laundry": [
    {
      "name": "Service Name",
      "phones": ["+91 XXXXX XXXXX"],
      "notes": "Additional information"
    }
  ],
  "xerox": [
    {
      "name": "Shop Name",
      "phones": ["Contact Number"],
      "notes": "Additional information"
    }
  ]
}
```

### 🛠️ Tools (`src/data/tools.json`)

**What to Update:**

- **Web resources** - Add useful external links for students
- **Internal tools** - Add new internal tool pages
- **Broken links** - Fix non-functional URLs
- **New tools** - Add both web resources and internal applications

**Data Structure:**

```json
{
  "web_resources": [
    {
      "name": "Resource Name",
      "url": "https://example.com",
      "description": "Brief description of the resource"
    }
  ],
  "internal_tools": [
    {
      "name": "Tool Name",
      "url": "/tools/tool-path",
      "description": "Description of the internal tool"
    }
  ]
}
```

### 📚 Academics (`src/data/academics.json`)

**What to Update:**

- **New academic portals** - Add new university systems
- **Updated URLs** - Fix broken or changed links
- **Login credentials** - Update shared credentials when they change
- **New resources** - Add new academic tools or platforms

**Data Structure:**

```json
[
  {
    "section": "Section Name",
    "items": [
      {
        "name": "Resource Name",
        "description": "Brief description",
        "url": "https://example.com",
        "credentials": {
          "userId": "username",
          "password": "password"
        }
      }
    ]
  }
]
```

## 💻 Code Contributions

### 🛠️ Development Setup

**Prerequisites:**

- **Bun** runtime (`>= 1.2`)
- **Git** for version control
- **Code editor** (VS Code recommended)

**Installation:**

```bash
# Clone your fork
git clone https://github.com/aaditagrawal/campus-dir.git
cd campus-dir

# Install dev dependencies (TypeScript types)
bun install

# Start development server with live rebuilds
bun run dev
```

**Verify Setup:**

- Open [http://localhost:3000](http://localhost:3000)
- Check that all pages load correctly
- Test search functionality
- Verify dark/light mode toggle

### 🏗️ Project Architecture

The site is a zero-runtime-dependency Bun static site generator that outputs plain HTML, CSS, and small browser scripts to `out/`:

```
src/
├── build.ts               # Static build, dev watcher, and local Bun HTTP server
├── pages.ts               # HTML page templates and route definitions
├── styles.css             # Shared design tokens and responsive styles
├── client/                # Minimal browser scripts (bundled with Bun.build)
│   ├── app.ts             # Theme toggle, mobile nav, favorites, vCard downloads, PWA banner
│   ├── favorites.ts       # Favorites page rendering and storage sync
│   ├── hostels.ts         # Hostel sorting
│   ├── restaurants.ts     # Restaurant live open/closed hours and sorting
│   ├── search.ts          # Client-side fuzzy search UI
│   └── warden.ts          # Mail-to-warden leave request form and share links
├── data/                  # JSON data files
│   ├── academics.json     # Academic portals and resources
│   ├── campus-life.json   # Campus life and support contacts
│   ├── emergency.json     # Emergency services contacts
│   ├── grievance.json     # Grievance redressal and Student Council contacts
│   ├── hostels.json       # Hostel information and warden details
│   ├── restaurants.json   # Restaurant directory with hours and contacts
│   ├── services.json      # General services (laundry, printing)
│   ├── tools.json         # Web resources and internal tools
│   └── travel.json        # Transportation services
└── lib/                   # Shared pure TypeScript modules
    ├── core.ts            # Escaping, slugify, vCard generation, phone helpers
    ├── corpus.ts          # Typed data loader and search corpus builder
    ├── icons.ts           # Inline SVG icon sprite generator
    ├── restaurant-hours.ts # Schedule compilation and open/closed evaluation
    └── search.ts          # Trigram + Damerau-Levenshtein fuzzy search index
```

### 🔧 Code Guidelines

#### **TypeScript Standards**

- **Strict typing** - Use proper TypeScript types for all functions and data structures
- **Zero runtime dependencies** - Keep `src/` free of external runtime packages; rely on Bun built-ins and standard Web APIs
- **HTML escaping** - Always escape untrusted/data strings with `esc()` from `src/lib/core.ts`

```typescript
// Good
interface Restaurant {
  name: string;
  phones: string[];
  deliveryFee?: string;
  hours?: Array<{ day: number; open: string; close: string }>;
}

// Avoid
const restaurant: any = { ... };
```

#### **Templates & Styling**

- **Templates** live in `src/pages.ts` as pure functions returning HTML strings
- **Client behavior** lives in small, page-scoped modules under `src/client/`
- **Styling** lives in `src/styles.css` using CSS custom properties and mobile-first responsive rules
- **Accessibility** - Include explicit `aria-label` attributes on icon-only buttons and semantic HTML landmarks

```typescript
// Good
const downloadBtn = `<button type="button" class="btn btn-g btn-xs" aria-label="Download contact">${icon("download", "ic14")}</button>`;
```

### 🔍 Search System

Search indexing and querying live in `src/lib/corpus.ts` and `src/lib/search.ts`, with the browser dialog in `src/client/search.ts`:

**Key Features:**

- **Pre-built static index** emitted to `out/assets/search-index.<hash>.json` during `bun run build`
- **Prefix, substring, phone-digit, and typo-tolerant matching** across all categories
- **Weighted ranking** - names and titles ranked above secondary metadata

**Adding New Searchable Content:**

1. Update `getAllSearchItems()` in `src/lib/corpus.ts`
2. Add or update types for the new JSON data
3. Run `bun test` to verify indexing and recall

### 📱 Responsive Design

**Breakpoints** (`src/styles.css`):

- **Mobile**: Default (< 640px)
- **Tablet**: `640px+`
- **Desktop**: `768px+`

## 🛠️ Tools Section

The tools section contains both external web resources and internal tools built into the site.

### **Adding Web Resources**

To add a new external web resource:

1. **Update `src/data/tools.json`**:

```json
{
  "web_resources": [
    {
      "name": "New Resource",
      "url": "https://example.com",
      "description": "Useful description for students"
    }
  ]
}
```

2. **Test the link** - Ensure it opens correctly and is useful for students
3. **Update search** - New resources are automatically included in the search index on build

### **Adding Internal Tools**

To create a new internal tool:

1. **Add a render function and route** in `src/pages.ts` (under `renderAllRoutes`, e.g. `"tools/your-tool/index.html"`)
2. **Add an optional client script** in `src/client/your-tool.ts` and register its entry point in `src/build.ts`
3. **Update `src/data/tools.json`**:

```json
{
  "internal_tools": [
    {
      "name": "Your Tool",
      "url": "/tools/your-tool/",
      "description": "Brief description of what the tool does"
    }
  ]
}
```

4. **Test thoroughly** - Run `bun run build`, `bun test`, and verify the page in desktop and mobile viewports

### **Example: Mail to Warden Tool**

The existing mail-to-warden tool (`renderMailToWarden()` in `src/pages.ts` + `src/client/warden.ts`) demonstrates the pattern:

- **Static HTML form** rendered at build time with embedded hostel metadata
- **Client-side validation, preview, and `mailto:` / share-link generation** in `src/client/warden.ts`
- **Shared styling** from `src/styles.css`

## 🧪 Testing & Quality

### **Code Quality Checks**

```bash
# Run unit and build tests
bun test

# Type-check all TypeScript files
bun run typecheck

# Build static output to out/
bun run build
```

### **Manual Testing Checklist**

- [ ] All pages load without errors
- [ ] Search functionality works across all categories
- [ ] Dark/light mode toggle works
- [ ] Mobile navigation functions properly
- [ ] vCard downloads work for all contact types
- [ ] Phone numbers are clickable and functional
- [ ] Responsive design works on different screen sizes
- [ ] Tools pages function correctly (especially forms)
- [ ] External links open in new tabs
- [ ] Internal navigation works smoothly

### **Performance Considerations**

- **Build speed** - Keep `bun run build` fast with zero heavy framework overhead
- **Bundle size** - Keep client scripts in `src/client/` minimal and page-scoped
- **Benchmarks** - Measure build and search timings with `bun run bench`

## 🔄 Pull Request Process

### **For Data Updates**

1. **Fork the repository**
2. **Create a branch** (optional for simple data updates)
3. **Edit the relevant JSON file** in `src/data/`
4. **Verify your changes** follow the data structure
5. **Create a Pull Request** with:
   - Clear title describing the change
   - Description of what was updated
   - Any verification steps taken

**Example PR Titles:**

- "Update Taco House phone number"
- "Add business hours for Kamath Cafe"
- "Update warden contact for Block 19"
- "Add new laundry service provider"

### **For Code Changes**

1. **Fork the repository**
2. **Create a feature branch:**
   ```bash
   git checkout -b feature/your-feature-name
   ```
3. **Make your changes** following code guidelines
4. **Test thoroughly** using the manual testing checklist
5. **Run quality checks:**
   ```bash
   bun test
   bun run typecheck
   bun run build
   ```
6. **Create a Pull Request** with:
   - Detailed description of changes
   - Screenshots if UI changes
   - Testing steps performed
   - Any breaking changes noted
   - **AI-assisted contributions**: If you used AI tools (Claude, GPT, etc.) to generate code, please include the prompt(s) used in your PR description to help maintainers understand the context and approach

### **PR Review Process**

**For Maintainers:**

- Review data accuracy and formatting
- Test functionality on different devices
- Check code quality and adherence to guidelines
- Verify no breaking changes
- Merge after approval

**For Contributors:**

- Respond to feedback promptly
- Make requested changes
- Test thoroughly before resubmitting
- Keep PRs focused and atomic

## 🐛 Issue Reporting

### **Data Issues**

- **Outdated information** - Report incorrect or old data
- **Missing information** - Point out gaps in current data
- **New services** - Suggest additions to the directory
- **Broken links** - Report non-functional URLs

### **Technical Issues**

- **App bugs** - Report functionality problems
- **UI issues** - Point out display or usability problems
- **Performance issues** - Report slow loading or responsiveness
- **Feature requests** - Suggest new functionality

### **Issue Template**

When creating an issue, please include:

1. **Type**: Data Issue / Bug Report / Feature Request
2. **Description**: Clear description of the problem
3. **Steps to reproduce** (for bugs)
4. **Expected behavior**
5. **Screenshots** (if applicable)
6. **Device/browser** information

## 📋 Data Guidelines

### ✅ What to Include

- **Accurate contact information** - Verify phone numbers before adding
- **Complete business details** - Hours, fees, addresses when available
- **Clear location descriptions** - Specific building names, landmarks
- **Current information** - Remove outdated or closed establishments
- **Consistent formatting** - Follow existing data structure patterns

### ❌ What to Avoid

- **Unverified information** - Don't add contacts you haven't confirmed
- **Personal phone numbers** - Only add official business contacts
- **Incomplete data** - Use "-" for unknown information, don't leave blank
- **Outdated information** - Remove closed businesses rather than leaving them
- **Inconsistent formatting** - Follow the established JSON structure

### 🔍 Verification Steps

Before submitting data updates:

1. **Call the number** to verify it's working
2. **Visit the location** to confirm addresses
3. **Check with multiple sources** for accuracy
4. **Update hours** by visiting during different times
5. **Confirm with staff** for official information
6. **Test the change** by running the app locally

## 🎯 Impact of Your Contribution

Your contributions directly help:

- **Freshmen** find their way around campus and access resources
- **Students** get food delivered quickly and contact services efficiently
- **Residents** contact their wardens easily with automated mail generation
- **Everyone** access emergency services when needed

**Every update makes the campus directory more useful for the MIT Manipal community!**

## 📞 Getting Help

- **GitHub Discussions** - Ask questions and share ideas
- **GitHub Issues** - Report bugs and request features
- **Code Review** - Learn from maintainer feedback
- **Community** - Connect with other contributors

---

**Thank you for helping keep MIT Manipal's campus directory accurate and useful! 🎓📚**

_This guide is maintained by the project contributors. If you find any issues or have suggestions for improvement, please open an issue or submit a pull request._
