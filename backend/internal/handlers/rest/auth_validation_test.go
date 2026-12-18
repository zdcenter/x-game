package rest

import "testing"

func TestIsValidUsername(t *testing.T) {
	valid := []string{"alice", "玩家一号", "player_01", "Pro-Gamer"}
	for _, name := range valid {
		if !isValidUsername(name) {
			t.Errorf("expected username %q to be valid", name)
		}
	}

	invalid := []string{"", "a", "anonymous", "guest_123", "bad name", "name\nline", "1234567890123456789012345"}
	for _, name := range invalid {
		if isValidUsername(name) {
			t.Errorf("expected username %q to be invalid", name)
		}
	}
}
