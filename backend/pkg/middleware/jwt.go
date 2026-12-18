package middleware

import (
	"log"
	"os"
	"strings"
	"sync"

	"github.com/gofiber/fiber/v3"
	"github.com/golang-jwt/jwt/v5"
)

var jwtWarnOnce sync.Once

// GetJWTSecret returns the HMAC signing key from JWT_SECRET env var,
// falling back to a dev-only secret with a warning log when unset.
func GetJWTSecret() []byte {
	if s := strings.TrimSpace(os.Getenv("JWT_SECRET")); s != "" {
		return []byte(s)
	}
	jwtWarnOnce.Do(func() {
		log.Println("[SECURITY WARNING] JWT_SECRET is not set; using dev fallback secret. Set JWT_SECRET in production!")
	})
	return []byte("dev_insecure_jwt_secret_change_me")
}

// GetUserID safely extracts the authenticated user ID from Fiber Locals.
func GetUserID(c fiber.Ctx) (uint, bool) {
	val := c.Locals("user_id")
	if val == nil {
		return 0, false
	}
	switch v := val.(type) {
	case float64:
		if v <= 0 {
			return 0, false
		}
		return uint(v), true
	case int:
		if v <= 0 {
			return 0, false
		}
		return uint(v), true
	case int64:
		if v <= 0 {
			return 0, false
		}
		return uint(v), true
	case uint:
		if v == 0 {
			return 0, false
		}
		return v, true
	default:
		return 0, false
	}
}

func extractAndVerifyToken(c fiber.Ctx) (jwt.MapClaims, string) {
	authHeader := c.Get("Authorization")
	var tokenString string

	if authHeader != "" {
		parts := strings.Split(authHeader, " ")
		if len(parts) == 2 && parts[0] == "Bearer" {
			tokenString = parts[1]
		}
	}

	// Fallback to query parameter for WebSockets
	if tokenString == "" {
		tokenString = c.Query("token")
	}

	if tokenString == "" {
		return nil, "Missing or invalid authorization token"
	}

	token, err := jwt.Parse(tokenString, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fiber.ErrUnauthorized
		}
		return GetJWTSecret(), nil
	})
	if err != nil || !token.Valid {
		return nil, "Invalid or expired token"
	}

	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		return nil, "Invalid token claims"
	}
	return claims, ""
}

func Protected() fiber.Handler {
	return func(c fiber.Ctx) error {
		claims, errMsg := extractAndVerifyToken(c)
		if claims == nil {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": errMsg})
		}

		c.Locals("user_id", claims["user_id"])
		c.Locals("role", claims["role"])

		return c.Next()
	}
}

// OptionalProtected tries to parse the token but does not return 401 if missing or invalid.
// It just sets locals if valid.
func OptionalProtected() fiber.Handler {
	return func(c fiber.Ctx) error {
		if claims, _ := extractAndVerifyToken(c); claims != nil {
			c.Locals("user_id", claims["user_id"])
			c.Locals("role", claims["role"])
		}

		return c.Next()
	}
}
