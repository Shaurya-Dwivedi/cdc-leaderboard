import { useState } from 'react';
import { CONFIG } from '../config';
import { useRewardTiers } from '../hooks/useRewards';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLeaderboard } from '../hooks/useLeaderboard';
import { useCurrentWeek, useWeeks } from '../hooks/useWeeks';
import { useCloseWeek, useReopenWeek } from '../hooks/usePoints';
import { Podium } from '../features/leaderboard/Podium';
import { RankedList } from '../features/leaderboard/RankedList';
import { UpcomingTab } from '../features/upcoming/UpcomingTab';
import { HallOfFame } from '../features/hall-of-fame/HallOfFame';
import { ActivityFeed } from '../features/leaderboard/ActivityFeed';
import { WinnerAnnouncement } from '../features/hall-of-fame/WinnerAnnouncement';
import { AwardPointsModal } from '../features/admin/AwardPointsModal';
import { BulkAwardModal } from '../features/admin/BulkAwardModal';
import { AddMemberModal } from '../features/admin/AddMemberModal';
import { AuditLog } from '../features/admin/AuditLog';
import { RewardManager } from '../features/admin/RewardManager';
import { AdminLoginModal } from '../features/admin/AdminLoginModal';
import { ConfirmDialog } from '../shared/ui/ConfirmDialog';
import { LayoutGroup } from 'motion/react';
import logo from '../assets/logo.png';
import './results-board.css';
import { cn } from '../lib/utils';
import { splitPodium } from '../lib/ranking';
import type { LeaderboardScope } from '../types';

const TABS = [
  { id: 'weekly', label: 'This Week' },
  { id: 'alltime', label: 'All Time' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'hall-of-fame', label: 'Hall of Fame' },
] as const;

const PLACE_NAME: Record<number, string> = { 1: '1st Place', 2: '2nd Place', 3: '3rd Place' };

export function LeaderboardPage() {
  const { user, isAdmin, logout } = useAuth();
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('view') as LeaderboardScope | 'hall-of-fame' | 'upcoming') || 'weekly';

  // Modals state
  const [isAwardOpen, setIsAwardOpen] = useState(false);
  const [selectedMemberForAward, setSelectedMemberForAward] = useState<string | null>(null);
  const [isBulkAwardOpen, setIsBulkAwardOpen] = useState(false);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [isAuditLogOpen, setIsAuditLogOpen] = useState(false);
  const [isRewardsOpen, setIsRewardsOpen] = useState(false);
  const [isCloseConfirmOpen, setIsCloseConfirmOpen] = useState(false);

  // Queries
  const { data: currentWeekData, serverOffset } = useCurrentWeek();
  const { data: closedWeeks = [] } = useWeeks();
  const { data: rewardTiers = [] } = useRewardTiers();
  const currentWeek = currentWeekData?.week;
  // An open week whose end has passed can only be a reopened one (the scheduler closes the latest).
  const isReopened = !!currentWeek && new Date(currentWeek.endAt).getTime() <= Date.now() + serverOffset;
  const lastClosed = closedWeeks[0];

  const leaderboardScope: LeaderboardScope = activeTab === 'alltime' ? 'alltime' : 'weekly';
  const { data: entries, isLoading } = useLeaderboard(leaderboardScope);

  const closeWeekMutation = useCloseWeek();
  const reopenWeekMutation = useReopenWeek();

  const handleTabChange = (tab: (typeof TABS)[number]['id']) => {
    setSearchParams({ view: tab });
  };

  const handleOpenAward = (memberId?: string) => {
    setSelectedMemberForAward(memberId || null);
    setIsAwardOpen(true);
  };

  const handleCloseWeek = () => {
    if (!currentWeek) return;
    closeWeekMutation.mutate(currentWeek.id);
  };

  const handleReopenWeek = () => {
    if (!lastClosed) return;
    const reason = window.prompt(
      'Enter reason for reopening week (will be recorded in audit ledger):',
      'Late reconciliation of weekend support tickets',
    );
    if (reason) {
      reopenWeekMutation.mutate({ weekId: lastClosed.id, reason });
    }
  };

  return (
    <div className="rb">
      {/* Header: logo, centred two-line title, admin controls */}
      <header className="bg-[#EBEBEB]">
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3">
          <img src={logo} alt="IIT Jodhpur" className="h-10 w-auto justify-self-start" />
          <div className="text-center leading-tight">
            <p className="rb-heading text-base md:text-lg">CDC Leaderboard</p>
            <p className="text-xs text-text-muted md:text-sm">IIT Jodhpur</p>
          </div>
          <div className="flex items-center justify-self-end gap-3">
            {isAdmin ? (
              <>
                <span className="hidden text-xs font-medium md:block">{user.name}</span>
                <button onClick={logout} className="rb-btn" title="Sign out">
                  Sign out
                </button>
              </>
            ) : (
              <button onClick={() => setIsLoginOpen(true)} className="rb-btn">
                Admin login
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Bronze band: page title, week status, view tabs */}
      <section className="bg-accent text-white">
        <div className="mx-auto max-w-6xl px-4 pb-4 pt-6">
          <h1 className="text-2xl font-semibold md:text-3xl">CDC Support Scoreboard</h1>
          <p className="mt-1 text-sm">
            {isReopened && currentWeek
              ? `Week ${currentWeek.id.replace('w-', '')} reopened for adjustments`
              : `${currentWeek ? `Week ${currentWeek.id.replace('w-', '')}` : 'This week'} · resets Sunday 23:59 IST`}
          </p>
          <nav aria-label="Leaderboard views" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => handleTabChange(t.id)}
                  aria-pressed={active}
                  className={cn(
                    'min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors',
                    active ? 'bg-white text-accent' : 'border border-white/70 text-white hover:bg-white/10',
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 px-4 py-8">
        {/* Admin Action Bar (Role === Admin only) */}
        {user.role === 'admin' && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            <button onClick={() => handleOpenAward()} className="rb-btn rb-btn-primary">
              Award Points
            </button>
            <button onClick={() => setIsBulkAwardOpen(true)} className="rb-btn">
              Bulk Award
            </button>
            <button onClick={() => setIsAddMemberOpen(true)} className="rb-btn">
              Add Member
            </button>
            <button onClick={() => setIsAuditLogOpen(true)} className="rb-btn">
              Audit Log
            </button>
            <button onClick={() => setIsRewardsOpen(true)} className="rb-btn">
              Rewards
            </button>

            {/* Finalize the open week; reopen the newest closed one for late adjustments */}
            {currentWeek?.status === 'open' && (
              <button
                onClick={() => setIsCloseConfirmOpen(true)}
                className="rb-btn"
                title={isReopened ? 'Re-close the reopened week' : 'Test scheduled week finalization job'}
              >
                {isReopened ? 'Re-close Week' : 'Finalize Week'}
              </button>
            )}
            {!isReopened && lastClosed && (
              <button
                onClick={handleReopenWeek}
                disabled={reopenWeekMutation.isPending}
                className="rb-btn"
                title={`Reopen Week ${lastClosed.id.replace('w-', '')} for late adjustments`}
              >
                Reopen Week {lastClosed.id.replace('w-', '')}
              </button>
            )}
          </div>
        )}

        {/* Content Area */}
        {activeTab === 'hall-of-fame' ? (
          <HallOfFame />
        ) : activeTab === 'upcoming' ? (
          <UpcomingTab isAdmin={isAdmin} />
        ) : (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-4">
            {/* Standings ledger */}
            <div className="rb-card p-4 md:p-6 lg:col-span-3">
              <h2 className="rb-heading pb-4 text-2xl md:text-3xl">
                {activeTab === 'weekly' ? 'Current Weekly Standings' : 'All-Time Champions'}
              </h2>

              <LayoutGroup>
                <div className="rb-colhead rb-grid hidden lg:grid" aria-hidden>
                  <span className="rb-rank">No.</span>
                  <span className="rb-name">Member</span>
                  <span className="rb-wk text-right">{leaderboardScope === 'alltime' ? 'This wk' : ''}</span>
                  <span className="rb-pts text-right">Points</span>
                </div>

                <Podium entries={entries} isLoading={isLoading} />

                <div className="mt-10 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border pt-3">
                  <h3 className="rb-heading text-sm uppercase tracking-[0.12em]">
                    Ranked Members <span className="rb-num">({splitPodium(entries).rest.length})</span>
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    Tie-break rule: Higher points → Earliest time reached → Alphabetical order.
                  </p>
                </div>

                <RankedList
                  entries={entries}
                  isLoading={isLoading}
                  scope={leaderboardScope}
                  onAwardPoints={user.role === 'admin' ? handleOpenAward : undefined}
                />
              </LayoutGroup>
            </div>

            {/* Activity feed & rewards */}
            <aside className="rb-card space-y-10 p-4 md:p-6">
              {isAdmin && <ActivityFeed />}

              <section>
                <h4 className="rb-heading border-b border-border pb-2 text-lg">Weekly Rewards</h4>
                <ul>
                  {rewardTiers.map((t) => (
                    <li key={t.place} className="flex items-baseline justify-between gap-3 border-b border-border py-2.5 text-xs">
                      <span className={cn('shrink-0', t.place === 1 ? 'font-bold' : 'text-text-muted')}>
                        {PLACE_NAME[t.place] ?? t.place}
                      </span>
                      <span className="text-right font-medium">{t.label}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-text-muted">
                  Points reset weekly every Sunday at {CONFIG.WEEK_END_TIME} ({CONFIG.TIMEZONE}). All past records remain permanently in Hall of Fame.
                </p>
              </section>
            </aside>
          </div>
        )}
      </main>

      <footer className="mt-12">
        <div className="bg-[#F7F7F7]">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-2">
            <div>
              <p className="rb-heading">CDC IITJ</p>
              <p className="mt-2 text-sm text-text-muted">Career Development Cell, IIT Jodhpur</p>
            </div>
            <div>
              <p className="rb-heading">Quick links</p>
              <ul className="mt-2 space-y-1 text-sm">
                <li>
                  <a href="https://spc.iitj.ac.in/" target="_blank" rel="noreferrer" className="text-text-muted hover:text-accent">
                    SPC IIT Jodhpur
                  </a>
                </li>
                <li>
                  <a href="https://placements-26.pages.dev/" target="_blank" rel="noreferrer" className="text-text-muted hover:text-accent">
                    Placement calendar
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="bg-[#232323] py-3 text-center text-xs text-white">© CDC, IIT Jodhpur 2026</div>
      </footer>

      {/* Admin Modals */}
      {user.role === 'admin' && (
        <>
          <AwardPointsModal
            open={isAwardOpen}
            onClose={() => {
              setIsAwardOpen(false);
              setSelectedMemberForAward(null);
            }}
            preselectedMemberId={selectedMemberForAward}
          />
          <BulkAwardModal
            open={isBulkAwardOpen}
            onClose={() => setIsBulkAwardOpen(false)}
          />
          <AddMemberModal
            open={isAddMemberOpen}
            onClose={() => setIsAddMemberOpen(false)}
          />
          <AuditLog
            open={isAuditLogOpen}
            onClose={() => setIsAuditLogOpen(false)}
          />
          <RewardManager
            open={isRewardsOpen}
            onClose={() => setIsRewardsOpen(false)}
          />
          <ConfirmDialog
            open={isCloseConfirmOpen}
            onClose={() => setIsCloseConfirmOpen(false)}
            onConfirm={handleCloseWeek}
            title="Finalize & Close Current Week?"
            message="This will snapshot standings, record the top 3 winners, generate pending reward vouchers, and transition to a new open week. This action is idempotent."
            confirmLabel="Finalize Week Now"
            variant="warning"
          />
        </>
      )}

      {/* Winner Announcement Popup (Shows on first visit after week close) */}
      <WinnerAnnouncement />

      <AdminLoginModal open={isLoginOpen} onClose={() => setIsLoginOpen(false)} />
    </div>
  );
}
