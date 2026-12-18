package middleware

import (
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/golang-jwt/jwt/v5"
	"github.com/x-game/backend/internal/domain"
)

func TestGetJWTSecretEnvOverride(t *testing.T) {
	t.Setenv("JWT_SECRET", "unit_test_secret_123456")
	if got := string(GetJWTSecret()); got != "unit_test_secret_123456" {
		t.Fatalf("expected env secret, got %q", got)
	}
}

func TestProtectedAndAdminMiddleware(t *testing.T) {
	t.Setenv("JWT_SECRET", "unit_test_secret_123456")

	app := fiber.New()
	app.Get("/me", Protected(), func(c fiber.Ctx) error {
		uid, ok := GetUserID(c)
		if !ok {
			return c.SendStatus(fiber.StatusUnauthorized)
		}
		return c.JSON(fiber.Map{"user_id": uid})
	})
	app.Get("/admin", Protected(), AdminProtected(), func(c fiber.Ctx) error {
		return c.SendStatus(fiber.StatusOK)
	})

	// 1. Missing token -> 401
	resp, err := app.Test(httptest.NewRequest("GET", "/me", nil))
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("expected 401 for missing token, got %d", resp.StatusCode)
	}

	// 2. User token -> 200 on /me, 403 on /admin
	userTok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"user_id": float64(42),
		"role":    string(domain.RoleUser),
		"exp":     time.Now().Add(time.Hour).Unix(),
	})
	userStr, err := userTok.SignedString(GetJWTSecret())
	if err != nil {
		t.Fatal(err)
	}

	reqMe := httptest.NewRequest("GET", "/me", nil)
	reqMe.Header.Set("Authorization", "Bearer "+userStr)
	resp, err = app.Test(reqMe)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200 on /me, got %d", resp.StatusCode)
	}

	reqAdminForbidden := httptest.NewRequest("GET", "/admin", nil)
	reqAdminForbidden.Header.Set("Authorization", "Bearer "+userStr)
	resp, err = app.Test(reqAdminForbidden)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != fiber.StatusForbidden {
		t.Fatalf("expected 403 for non-admin, got %d", resp.StatusCode)
	}

	// 3. Admin token -> 200 on /admin
	adminTok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"user_id": float64(1),
		"role":    string(domain.RoleAdmin),
		"exp":     time.Now().Add(time.Hour).Unix(),
	})
	adminStr, err := adminTok.SignedString(GetJWTSecret())
	if err != nil {
		t.Fatal(err)
	}
	reqAdminOK := httptest.NewRequest("GET", "/admin", nil)
	reqAdminOK.Header.Set("Authorization", "Bearer "+adminStr)
	resp, err = app.Test(reqAdminOK)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200 for admin, got %d", resp.StatusCode)
	}
}
