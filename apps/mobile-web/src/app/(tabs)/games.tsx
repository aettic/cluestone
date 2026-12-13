import { Body, Card, Screen } from '@/components/screen';

export default function GamesScreen() {
  return (
    <Screen title="Games">
      <Card>
        <Body>Your game history will live here: results, journals, replays and win rates with sample sizes.</Body>
        <Body muted>Coming in Milestone 4.</Body>
      </Card>
    </Screen>
  );
}
