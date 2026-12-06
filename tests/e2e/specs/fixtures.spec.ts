import { expect, test } from '../fixtures';

test.describe('fixtures', () => {
  test('the team filter shows only that team, and is kept in the address', async ({ fixturesPage }) => {
    await fixturesPage.open();
    await fixturesPage.showTeam('senior-ladies');
    await expect(fixturesPage.page).toHaveURL(/team=senior-ladies/);
    const teams = await fixturesPage.visibleResultTeams();
    expect(teams.length).toBeGreaterThan(0);
    expect(new Set(teams)).toEqual(new Set(['senior-ladies']));
  });

  test('switching season keeps the chosen team', async ({ fixturesPage }) => {
    await fixturesPage.open('/fixtures/?team=senior-men');
    await fixturesPage.chooseSeason('2025');
    await expect(fixturesPage.page).toHaveURL(/\/fixtures\/2025\/\?team=senior-men$/);
    await expect(fixturesPage.heading).toHaveText('Results 2025');
    await expect(fixturesPage.teamFilter).toHaveValue('senior-men');
    await expect(fixturesPage.upcomingSection).toHaveCount(0);
  });

  test('a walkover shows who conceded, without a made-up score', async ({ teamPage }) => {
    await teamPage.openTeam('girls-u14-u16');
    const walkover = teamPage.firstWalkover();
    await expect(walkover.root).toContainText('conceded the game');
    await expect(walkover.scores).toHaveCount(0);
    await expect(walkover.outcomeBadge).toHaveText('Won');
  });

  test('team pages link to their previous seasons', async ({ teamPage }) => {
    await teamPage.openTeam('senior-men');
    await teamPage.previousSeasonLink('2024').click();
    await expect(teamPage.page).toHaveURL(/\/fixtures\/2024\/\?team=senior-men$/);
  });

  test('upcoming games show both crests and home or away with the venue', async ({ homePage }) => {
    await homePage.open();
    const game = homePage.firstUpcomingGame();
    await expect(game.root).toBeVisible();
    await expect(game.ourCrestImage).toHaveAttribute('src', '/images/crest-104.png');
    await expect(game.opponentCrest).toHaveCount(1);
    await expect(game.venueLine).toHaveText(/^(Home|Away)( · .+)?$/);
  });
});
