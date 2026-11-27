# Guidely Frontend

A modern Next.js application for creating, editing, and sharing interactive product demos with video capture, tooltips, and step-by-step guidance.

## Overview

Guidely Frontend is a powerful web interface that works with the Guidely Chrome Extension and backend API to create Supademo-style interactive product demonstrations. It features a comprehensive dashboard, drag-and-drop editor, and an immersive player for sharing demos.

## Features

### 🎯 Dashboard
- **Demo Management**: View all your demos with search and filtering
- **Real-time Stats**: Track total demos, steps, and published demos
- **Quick Actions**: Create, rename, delete, and navigate to demos
- **Grid Layout**: Beautiful card-based interface with thumbnails

### ✏️ Editor (`/edit/[id]`)
- **Drag & Drop Reordering**: Reorganize steps with smooth animations
- **Multi-language Support**: English and Arabic (RTL) tooltip descriptions
- **Tooltip Customization**: Adjust position, text, and coordinates with sliders
- **Video/Screenshot Preview**: See captured media for each step
- **Click Hotspot Visualization**: View recorded click coordinates and target elements
- **Real-time Saving**: Ctrl+S keyboard shortcut with save status indicators
- **Step Information**: Detailed metadata including viewport dimensions and click data

### 🎬 Demo Player (`/demo/[token]`)
- **Intro Screen**: Branded cover page with demo preview
- **Video Playback**: Smooth playback of recorded interaction clips
- **Zoom Animations**: Automatic zoom into hotspots (1.4× scale)
- **Interactive Tooltips**: Context-aware positioning with navigation controls
- **Pulsing Hotspots**: Visual indicators for click targets
- **Progress Controls**: Play/pause, step navigation, and replay
- **Completion Screen**: Branded ending with CTA buttons
- **Keyboard Navigation**: Arrow keys and spacebar support

## Tech Stack

- **Framework**: Next.js 14.2.35 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **UI Components**: Custom components with modern animations
- **Drag & Drop**: @hello-pangea/dnd
- **State Management**: React Hooks

## Project Structure

```
guidely-fe/
├── app/
│   ├── page.tsx              # Dashboard - demos grid
│   ├── edit/[id]/page.tsx    # Editor - step customization
│   ├── demo/[token]/page.tsx # Player - public demo viewer
│   └── layout.tsx            # Root layout
├── components/
│   ├── dashboard/            # Dashboard components (Sidebar, DemoCard)
│   ├── editor/               # Editor components
│   ├── modals/               # NewDemoModal, etc.
│   ├── icons/                # Icon components
│   └── StepMedia.tsx         # Video/image renderer
├── lib/
│   ├── api.ts                # Backend API client
│   ├── types.ts              # TypeScript type definitions
│   └── utils.ts              # Utility functions
└── public/                   # Static assets
```

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- Guidely Backend API running (default: `http://localhost:8000`)

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd guidely-fe
```

2. Install dependencies:
```bash
npm install
```

3. Configure environment variables:

Create a `.env.local` file in the root directory:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

4. Run the development server:
```bash
npm run dev
```

5. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Available Scripts

- `npm run dev` - Start development server on port 3000
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run lint` - Run ESLint

## Key Components

### Dashboard (`app/page.tsx`)
The main landing page featuring:
- Demo cards with thumbnails and metadata
- Search functionality
- Statistics overview
- New demo creation modal
- Delete and rename capabilities

### Editor (`app/edit/[id]/page.tsx`)
Full-featured editor with:
- Left panel: Draggable step thumbnails
- Center panel: Media preview with overlay controls
- Bottom panel: Tabbed interface for tooltip editing and step info
- Top bar: Save, preview, and share buttons

### Demo Player (`app/demo/[token]/page.tsx`)
Public viewer implementing Supademo-style playback:
- State machine: `playing` → `zooming-in` → `active` → `zooming-out`
- Video clip playback with recorded cursor movements
- Automatic zoom into click hotspots
- Interactive tooltips with step navigation
- Branded UI with customizable accent colors

### API Client (`lib/api.ts`)
Handles all backend communication:
- `fetchDemos()` - Get all demos with steps
- `fetchDemo(id)` - Get single demo
- `createDemo(title)` - Create new demo
- `updateDemo(id, data)` - Update demo metadata
- `updateStep(demoId, stepId, data)` - Update step tooltips/coordinates
- `deleteDemo(id)` / `deleteStep(demoId, stepId)` - Delete operations

## Integration with Backend

The frontend communicates with the FastAPI backend via REST API:

**Base URL**: `NEXT_PUBLIC_API_URL` (default: `http://localhost:8000`)

**Key Endpoints Used**:
- `GET /api/demos` - List all demos
- `GET /api/demos/:id` - Get demo details
- `GET /api/demos/:id/steps` - Get demo steps
- `POST /api/demos` - Create demo
- `PATCH /api/demos/:id` - Update demo
- `PATCH /api/demos/:id/steps/:stepId` - Update step
- `DELETE /api/demos/:id` - Delete demo
- `DELETE /api/demos/:id/steps/:stepId` - Delete step

## Media Handling

The application handles two types of media per step:
- **Screenshots** (`image_url`): Static captures for each step
- **Videos** (`video_url`): Short clips showing lead-up interactions

Media URLs are normalized to work with both local development and S3 storage.

## Styling & Theming

- Uses Tailwind CSS for utility-first styling
- Custom CSS animations for zoom, fade, and slide effects
- Theme colors configurable via demo-level `accent_color` and `cta_color`
- Responsive design optimized for desktop and tablet views

## Keyboard Shortcuts

### Editor
- `Ctrl/Cmd + S` - Save tooltip changes
- `Escape` - Close share modal

### Player
- `Arrow Right` / `Arrow Down` / `Space` - Next step
- `Arrow Left` / `Arrow Up` - Previous step
- `Escape` - Close share modal (when applicable)

## Features Roadmap

- [ ] Mobile-responsive editor
- [ ] Bulk operations (delete, duplicate)
- [ ] Demo templates
- [ ] Advanced branding options
- [ ] Export to PDF/HTML
- [ ] Analytics and viewer tracking
- [ ] Team collaboration features

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is part of the Guidely suite. All rights reserved.

## Related Projects

- **guidely-be**: FastAPI backend for data persistence and storage
- **guidely-extension**: Chrome extension for recording browser interactions

## Support

For issues, questions, or contributions, please open an issue in the repository.
