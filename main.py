'''
This is a driver file . This will be used to take the user input and display the board
'''


import pygame as p
from Engine import ChessEngine, SmartMoveFinder
import copy
import csv
import os
import queue
import threading
import uuid
from datetime import datetime

# True = a human plays that side, False = the AI (Engine/SmartMoveFinder.py) plays it
PLAYER_ONE_HUMAN = True   # white
PLAYER_TWO_HUMAN = False  # black


MOVE_DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "MoveData.csv")
MOVE_DATA_HEADER = [
    "game_id",        # unique id per game session, so moves can be grouped by game
    "timestamp",      # when the move was played
    "move_number",    # ply number in the game (1 = white's first move, 2 = black's reply, ...)
    "action",         # "move" or "undo" (undo rows tell the AI to discard the previous move)
    "player",         # "w" or "b" - who made the move
    "piece_moved",    # e.g. "wp", "bN"
    "piece_captured", # e.g. "bQ", or "--" if nothing was captured
    "start_row", "start_col", "end_row", "end_col",  # numeric coordinates (0-7)
    "notation",       # e.g. "e2e4"
    "board_before",   # FEN piece placement of the board BEFORE the move
    "board_after",    # FEN piece placement of the board AFTER the move
]


def board_to_fen(board):
    '''
    Converts the board (8x8 list of "wP", "bK", "--" ...) into the piece-placement part of a FEN string,
    a standard compact format chess AIs/libraries can read directly.
    '''
    rows = []
    for row in board:
        fen_row = ""
        empty = 0
        for square in row:
            if square == "--":
                empty += 1
            else:
                if empty:
                    fen_row += str(empty)
                    empty = 0
                letter = square[1]
                fen_row += letter.upper() if square[0] == "w" else letter.lower()
        if empty:
            fen_row += str(empty)
        rows.append(fen_row)
    return "/".join(rows)


def save_move_data(row):
    '''
    Appends a single row to MoveData.csv, writing the header first if the file is new.
    Written immediately so no data is lost if the game crashes or is closed.
    '''
    file_exists = os.path.isfile(MOVE_DATA_FILE) and os.path.getsize(MOVE_DATA_FILE) > 0
    with open(MOVE_DATA_FILE, "a", newline="") as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow(MOVE_DATA_HEADER)
        writer.writerow(row)


def log_move(game_id, action, move, board_before, board_after, move_number):
    save_move_data([
        game_id,
        datetime.now().isoformat(timespec="seconds"),
        move_number,
        action,
        move.pieceMoved[0],
        move.pieceMoved,
        move.pieceCaptured,
        move.startRow, move.startCol, move.endRow, move.endCol,
        move.getChessNotation(),
        board_before,
        board_after,
    ])


WIDTH = HEIGHT = 512 # 400 is also a good size
DIMENSIONS = 8 #chess board is 8x8
SQ_SIZE = WIDTH // DIMENSIONS
MAX_FPS = 15 # for animation later on
IMAGES = {}

'''
Initailize a global dictionary of images. This will be initialized once and then reused.
'''


def load_images():
    # the engine names pawns "wp"/"bp", while the image files are wP.png/bP.png
    piece_names = ["wp", "wR", "wN", "wB", "wQ", "wK", "bp", "bR", "bN", "bB", "bQ", "bK"]
    for piece in piece_names:
        file_name = piece[0] + piece[1].upper() + ".png"
        # convert_alpha() turns the image into the screen's pixel format once, which makes every blit much faster
        IMAGES[piece] = p.transform.smoothscale(p.image.load("Assests/" + file_name).convert_alpha(), (SQ_SIZE, SQ_SIZE))


def find_ai_move(gs_copy, valid_moves, result):
    '''
    Runs in a background thread so the window stays responsive while the AI thinks.
    It gets a copy of the game, because the search makes and undoes moves on the board it is given.
    findBestMoveMinMax stores the move it picks in SmartMoveFinder.nextMove (it also reads its own queue
    back out to print it), so the move is read from there.
    '''
    SmartMoveFinder.findBestMoveMinMax(gs_copy, list(gs_copy.getValidMoves()), queue.Queue())
    ai_move = SmartMoveFinder.nextMove
    if ai_move is None or ai_move not in valid_moves:
        ai_move = SmartMoveFinder.findRandomMoves(valid_moves)
    # hand back the matching move from the real game's own list
    result.append(valid_moves[valid_moves.index(ai_move)])


'''
This is going to be the main driver and handle all the user input .
'''


def main():
    p.init()
    screen = p.display.set_mode((WIDTH, HEIGHT))
    clock = p.time.Clock()
    screen.fill(p.Color("white"))
    gs = ChessEngine.GameState()
    valid_moves = gs.getValidMoves() # generated once per position, not on every click
    move_made = False #Flag variable for when a move is made, to make it such that valid_moves is only called once. Bcz its a expensive operation
    needs_redraw = True # only redraw the screen when something changed

    # print(gs.board)
    # print(IMAGES.keys())
    load_images() # Only loading this once, before the while loop.
    running = True
    sq_selected = () #No square is selected initially, This will keep track of last mouse click location tuple:(row, col)
    player_clicks = [] # keeps track of player clicks, two tuples per click: (start_row, start_col) and (end_row, end_col)
    game_id = uuid.uuid4().hex[:8] # unique id for this game, used to group moves in MoveData.csv
    game_over = False
    ai_thread = None   # the background search, while the AI is thinking
    ai_result = []     # the thread puts its chosen move in here
    ai_discard = False # set by undo: the running search is for an old position, ignore its move
    while running:
        human_turn = (gs.whiteToMove and PLAYER_ONE_HUMAN) or (not gs.whiteToMove and PLAYER_TWO_HUMAN)
        for event in p.event.get():
            needs_redraw = True # any event (click, key, window restored/uncovered) may change what's on screen
            if event.type == p.QUIT:
                running = False
            #mouse handlers
            elif event.type == p.MOUSEBUTTONDOWN and human_turn and not game_over:
                location = p.mouse.get_pos() #This is the x&y coordinates of the mouse
                print(location)
                col = location[0] // SQ_SIZE
                row = location[1] // SQ_SIZE
                print(col, row)
                if sq_selected == (row, col):# The user has selected the same square, deselect it
                    sq_selected = () # Deselect the square
                    player_clicks = [] # Clear the player clicks
                else:
                    sq_selected = (row, col)
                    player_clicks.append(sq_selected) # we append the first and second clicks of the player and save it in the player_clicks list

                if len(player_clicks) == 2: # After 2nd click
                    move = ChessEngine.Move(player_clicks[0], player_clicks[1], gs.board)
                    print(move.getChessNotation())
                    if move in valid_moves:
                        # use the engine's own copy of the move: it carries the castling / en passant flags
                        move = valid_moves[valid_moves.index(move)]
                        board_before = board_to_fen(gs.board)
                        gs.makeMove(move)
                        log_move(game_id, "move", move, board_before, board_to_fen(gs.board), len(gs.moveLog))
                        move_made = True
                        sq_selected = ()  # reset our clicks
                        player_clicks = []
                    else:
                        player_clicks = [sq_selected]

            # key handlers
            elif event.type == p.KEYDOWN:
                if event.key == p.K_z:# when "z" is pressed
                    # a search that is still running is for the old position, so ignore its move
                    if ai_thread is not None:
                        ai_discard = True
                    # against the AI, keep undoing until it is a human's turn again, otherwise the AI would replay at once
                    while len(gs.moveLog) != 0:
                        undone_move = gs.moveLog[-1]
                        move_number = len(gs.moveLog)
                        board_before = board_to_fen(gs.board)
                        gs.undoMove()
                        log_move(game_id, "undo", undone_move, board_before, board_to_fen(gs.board), move_number)
                        if (gs.whiteToMove and PLAYER_ONE_HUMAN) or (not gs.whiteToMove and PLAYER_TWO_HUMAN):
                            break
                    sq_selected = ()
                    player_clicks = []
                    game_over = False
                    move_made = True

        # the AI's turn: start a search, and play its move once the search has finished
        human_turn = (gs.whiteToMove and PLAYER_ONE_HUMAN) or (not gs.whiteToMove and PLAYER_TWO_HUMAN)
        if ai_thread is not None and not ai_thread.is_alive():
            print("done thinking")
            ai_thread = None
            discard, ai_discard = ai_discard, False
            if ai_result and not discard and not game_over and not human_turn:
                ai_move = ai_result[0]
                board_before = board_to_fen(gs.board)
                gs.makeMove(ai_move)
                log_move(game_id, "move", ai_move, board_before, board_to_fen(gs.board), len(gs.moveLog))
                move_made = True
                needs_redraw = True
        # only one search at a time: they share SmartMoveFinder.nextMove
        if ai_thread is None and not game_over and not human_turn and not move_made:
            print("thinking..")
            ai_result = []
            ai_thread = threading.Thread(target=find_ai_move, args=(copy.deepcopy(gs), valid_moves, ai_result), daemon=True)
            ai_thread.start()

        if move_made:
            valid_moves = gs.getValidMoves()
            move_made = False
            game_over = gs.checkmate or gs.stalemate
        if needs_redraw:
            draw_game_state(screen, gs)
            if game_over:
                text = "Stalemate" if gs.stalemate else ("Black wins by checkmate" if gs.whiteToMove else "White wins by checkmate")
                draw_end_game_text(screen, text)
            p.display.flip()
            needs_redraw = False
        clock.tick(MAX_FPS)


'''
This function draws the board and pieces on the screen. Responsible for all the graphic within a current game state
'''
def draw_game_state(screen, gs):
    draw_board(screen)# Draw sqaure in board
    #Add in pieces and highlight or move suggestion (later)
    draw_pieces(screen, gs.board)#draw pieces on that squares


def draw_end_game_text(screen, text):
    font = p.font.SysFont("Helvetica", 32, True, False)
    text_object = font.render(text, True, p.Color("gray"))
    text_location = text_object.get_rect(center=(WIDTH // 2, HEIGHT // 2))
    screen.blit(text_object, text_location)
    screen.blit(font.render(text, True, p.Color("black")), text_location.move(2, 2))


'''
This function is here to draw all the squares on the board. In chess boards, the top left square is always white, so the board is drawn with alternating colors.
'''
BOARD_SURFACE = None # the 64 squares, drawn once and then reused every frame


def draw_board(screen):
    global BOARD_SURFACE
    if BOARD_SURFACE is None:
        BOARD_SURFACE = p.Surface((WIDTH, HEIGHT)).convert()
        colors = [p.Color("white"), p.Color("gray")]
        for row in range(DIMENSIONS):
            for col in range(DIMENSIONS):
                color = colors[(row + col) % 2]
                p.draw.rect(BOARD_SURFACE, color, p.Rect(col * SQ_SIZE, row * SQ_SIZE, SQ_SIZE, SQ_SIZE))
    screen.blit(BOARD_SURFACE, (0, 0)) # one blit instead of 64 rectangle draws



'''
This function is here to draw all the pieces on the board. The order is important, so the pieces are drawn in order from top to bottom, left to right.
We also put the piece on the draw_board function so the pieces are drawn on top of the board.
This will only be called when the board is drawn and it will be called only once.
'''


def draw_pieces(screen, board):
    for row in range(DIMENSIONS):
        for column in range(DIMENSIONS):
            piece = board[row][column]
            if piece != "--":#Not empty string
                screen.blit(IMAGES[piece], (column * SQ_SIZE, row * SQ_SIZE))





if __name__ == "__main__":
    main()
