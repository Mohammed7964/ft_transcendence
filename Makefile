# Run the whole project with a single command: make
all up down logs fclean re:
	@$(MAKE) -C dk $@

.PHONY: all up down logs fclean re
