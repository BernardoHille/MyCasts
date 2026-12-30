'use client'
import { Stats, Year } from '@/ui/stats'
import { Preserve } from '@/ui/preserve'
import { Feeds, FeedWatcher } from '@/ui/feeds'
import { ImportPage } from '@/ui/import'
import { Drive } from '@/ui/drive'
import { Shell } from '@/ui/layout'
import { CollectionPage, Explore, Home } from '@/ui/home'
import {
  LibraryPage,
  Podcasts,
  AllEpisodes,
  Stars,
  PodcastDetail,
  EpisodeDetail,
  PlaylistPage,
  Bookmarks,
  HistoryPage,
} from '@/ui/library'
import { Search, TimeMachine } from '@/ui/discovery'
import { useUI } from '@/ui/nav'
import { SettingsPage, Privacy, About } from '@/ui/settings'
import { Downloads } from '@/ui/downloads'
import { Storage } from '@/ui/storage'
import { Dialogs } from '@/ui/dialogs'
function Content() {
  const page = useUI((s) => s.page)
  switch (page) {
    case 'stats':
      return <Stats />
    case 'year':
      return <Year />
    case 'preserve':
      return <Preserve />
    case 'rss':
      return <Feeds />
    case 'import':
      return <ImportPage />
    case 'drive':
      return <Drive />
    case 'settings':
      return <SettingsPage />
    case 'privacy':
      return <Privacy />
    case 'about':
      return <About />
    case 'downloads':
      return <Downloads />
    case 'storage':
      return <Storage />
    case 'search':
      return <Search />
    case 'time':
      return <TimeMachine />
    case 'library':
      return <LibraryPage />
    case 'archive':
    case 'podcasts':
      return <Podcasts />
    case 'episodes':
      return <AllEpisodes />
    case 'star':
      return <Stars />
    case 'episode':
      return <EpisodeDetail />
    case 'podcast':
      return <PodcastDetail />
    case 'playlist':
      return <PlaylistPage />
    case 'history':
      return <HistoryPage />
    case 'bookmarks':
      return <Bookmarks />
    case 'collection':
      return <CollectionPage />
    case 'explore':
      return <Explore />
    default:
      return <Home />
  }
}
export default function Page() {
  return (
    <Shell dialogs={<Dialogs />}>
      <FeedWatcher />
      <Content />
    </Shell>
  )
}
