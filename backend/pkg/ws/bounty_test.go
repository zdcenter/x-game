package ws

import (
	"testing"
)

func TestValidateAndConsumeRoomBounty(t *testing.T) {
	roomID := "test_bounty_room_1"
	room, err := CreateRoom(roomID, "sliding", "speed", "easy", "alice", "", 1, 50)
	if err != nil {
		t.Fatalf("CreateRoom failed: %v", err)
	}
	defer DismissRoom(roomID, "alice")

	room.mu.Lock()
	room.Contestants["bob"] = true
	room.mu.Unlock()

	// 1. Reject forged room or wrong bounty
	if got := ValidateAndConsumeRoomBounty("nonexistent#r1", "alice", 50); got != 0 {
		t.Fatalf("expected 0 for nonexistent room, got %d", got)
	}
	if got := ValidateAndConsumeRoomBounty(roomID+"#r1", "alice", 9999); got != 0 {
		t.Fatalf("expected 0 for mismatched bounty, got %d", got)
	}
	if got := ValidateAndConsumeRoomBounty(roomID+"#r1", "mallory", 50); got != 0 {
		t.Fatalf("expected 0 for non-contestant, got %d", got)
	}

	// 2. Allow valid contestant once, reject duplicate claim in same round
	if got := ValidateAndConsumeRoomBounty(roomID+"#r1", "alice", 50); got != 50 {
		t.Fatalf("expected 50 for valid contestant, got %d", got)
	}
	if got := ValidateAndConsumeRoomBounty(roomID+"#r1", "alice", 50); got != 0 {
		t.Fatalf("expected 0 on duplicate round claim, got %d", got)
	}

	// 3. Dismiss room, second contestant can still settle from archived room once
	DismissRoom(roomID, "alice")
	if got := ValidateAndConsumeRoomBounty(roomID+"#r1", "bob", 50); got != 50 {
		t.Fatalf("expected 50 for second contestant after dismiss, got %d", got)
	}
	if got := ValidateAndConsumeRoomBounty(roomID+"#r1", "bob", 50); got != 0 {
		t.Fatalf("expected 0 on duplicate claim after dismiss, got %d", got)
	}
}

func TestClampBountyCoins(t *testing.T) {
	if got := clampBountyCoins(-10); got != 0 {
		t.Fatalf("expected 0 for negative bounty, got %d", got)
	}
	if got := clampBountyCoins(50000); got != MaxBountyCoins {
		t.Fatalf("expected %d for oversized bounty, got %d", MaxBountyCoins, got)
	}
}
