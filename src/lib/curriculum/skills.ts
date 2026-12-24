/**
 * The K–8 math skill graph the learner model reasons over.
 *
 * Each skill is small enough to practise in one sitting and names the skills
 * it builds on. Grade 0 is kindergarten. The graph is data, not code: adding a
 * subject means adding skills here, nothing else has to change.
 */

export type Strand =
  | "number"
  | "operations"
  | "fractions"
  | "ratios"
  | "algebra"
  | "geometry"
  | "data";

export const STRAND_LABELS: Record<Strand, string> = {
  number: "Number sense & place value",
  operations: "Whole-number operations",
  fractions: "Fractions & decimals",
  ratios: "Ratios, rates & percent",
  algebra: "Expressions, equations & functions",
  geometry: "Geometry & measurement",
  data: "Data & probability",
};

export const STRANDS = Object.keys(STRAND_LABELS) as Strand[];

export interface Skill {
  id: string;
  name: string;
  /** 0 = kindergarten, 1–8 = grade. */
  grade: number;
  strand: Strand;
  /** What a child who has mastered this can do. */
  description: string;
  /** Ids of skills this one builds on directly. */
  prerequisites: string[];
}

function s(
  id: string,
  grade: number,
  strand: Strand,
  name: string,
  description: string,
  prerequisites: string[] = [],
): Skill {
  return { id, name, grade, strand, description, prerequisites };
}

export const SKILLS: Skill[] = [
  // Kindergarten
  s("k-count-20", 0, "number", "Counting to 20", "Counts up to 20 objects and matches a count to its written number."),
  s("k-compare-numbers", 0, "number", "Comparing numbers to 10", "Says which of two groups or numbers up to 10 is more, fewer or the same.", ["k-count-20"]),
  s("k-add-sub-5", 0, "operations", "Adding and subtracting within 5", "Joins and takes apart small groups, and answers sums and differences within 5.", ["k-count-20"]),
  s("k-make-10", 0, "operations", "Pairs that make 10", "Finds the number that makes 10 with any number from 1 to 9.", ["k-add-sub-5"]),
  s("k-shapes", 0, "geometry", "Naming shapes", "Names circles, squares, triangles, rectangles, cubes, cones, cylinders and spheres and describes them."),

  // Grade 1
  s("g1-count-120", 1, "number", "Numbers to 120", "Counts, reads and writes numbers up to 120 starting from any number.", ["k-count-20"]),
  s("g1-place-value-tens-ones", 1, "number", "Tens and ones", "Explains a two-digit number as tens and ones and compares two-digit numbers.", ["g1-count-120"]),
  s("g1-add-sub-20", 1, "operations", "Adding and subtracting within 20", "Adds and subtracts within 20 using strategies such as making ten and counting on.", ["k-make-10"]),
  s("g1-missing-number", 1, "algebra", "Finding the missing number", "Solves equations such as 8 + ? = 11 and decides whether an equation is true.", ["g1-add-sub-20"]),
  s("g1-add-2digit", 1, "operations", "Adding to a two-digit number", "Adds a one-digit number or a multiple of ten to a two-digit number.", ["g1-place-value-tens-ones", "g1-add-sub-20"]),
  s("g1-time-hour-half", 1, "geometry", "Telling time to the half hour", "Reads clocks to the hour and half hour.", ["g1-count-120"]),
  s("g1-length-compare", 1, "geometry", "Comparing and measuring lengths", "Orders objects by length and measures with same-size units.", ["k-compare-numbers"]),

  // Grade 2
  s("g2-place-value-hundreds", 2, "number", "Hundreds, tens and ones", "Reads, writes and compares three-digit numbers using place value.", ["g1-place-value-tens-ones"]),
  s("g2-add-sub-100", 2, "operations", "Adding and subtracting within 100", "Adds and subtracts two-digit numbers, regrouping when needed.", ["g1-add-2digit"]),
  s("g2-add-sub-1000", 2, "operations", "Adding and subtracting within 1,000", "Adds and subtracts three-digit numbers and explains the regrouping.", ["g2-add-sub-100", "g2-place-value-hundreds"]),
  s("g2-skip-count-arrays", 2, "operations", "Skip counting and equal groups", "Skip counts by 2s, 5s and 10s and totals equal groups and arrays by repeated addition.", ["g1-add-sub-20"]),
  s("g2-word-problems-add-sub", 2, "operations", "Addition and subtraction word problems", "Solves one- and two-step story problems within 100 and explains the steps.", ["g2-add-sub-100"]),
  s("g2-money", 2, "geometry", "Counting money", "Finds the value of a set of coins and bills and makes change in simple cases.", ["g2-add-sub-100", "g2-skip-count-arrays"]),
  s("g2-time-5min", 2, "geometry", "Telling time to five minutes", "Reads clocks to the nearest five minutes and uses a.m. and p.m.", ["g1-time-hour-half", "g2-skip-count-arrays"]),
  s("g2-measure-length", 2, "geometry", "Measuring in inches and centimetres", "Measures and estimates lengths with rulers and compares two lengths.", ["g1-length-compare"]),

  // Grade 3
  s("g3-mult-concept", 3, "operations", "What multiplication means", "Explains a × b as a groups of b and models it with arrays and equal groups.", ["g2-skip-count-arrays"]),
  s("g3-mult-facts", 3, "operations", "Multiplication facts to 10 × 10", "Recalls or quickly works out products up to 10 × 10.", ["g3-mult-concept"]),
  s("g3-div-concept", 3, "operations", "What division means", "Explains division as sharing or grouping and links it to multiplication.", ["g3-mult-concept"]),
  s("g3-div-facts", 3, "operations", "Division facts", "Divides within 100 using known multiplication facts.", ["g3-div-concept", "g3-mult-facts"]),
  s("g3-round-10-100", 3, "number", "Rounding to tens and hundreds", "Rounds whole numbers to the nearest 10 or 100 and uses rounding to estimate.", ["g2-place-value-hundreds"]),
  s("g3-fractions-concept", 3, "fractions", "What a fraction is", "Explains a fraction as equal parts of a whole and places fractions on a number line.", ["g2-skip-count-arrays"]),
  s("g3-fractions-compare-same", 3, "fractions", "Comparing simple fractions", "Compares fractions with the same numerator or the same denominator and spots simple equivalents.", ["g3-fractions-concept"]),
  s("g3-area-perimeter", 3, "geometry", "Area and perimeter of rectangles", "Finds area by counting squares or multiplying, finds perimeter, and tells the two apart.", ["g3-mult-concept", "g2-measure-length"]),
  s("g3-word-problems-mult-div", 3, "operations", "Two-step word problems", "Solves two-step story problems using all four operations and checks the answer makes sense.", ["g3-mult-facts", "g3-div-concept", "g2-word-problems-add-sub"]),
  s("g3-time-elapsed", 3, "geometry", "Elapsed time", "Tells time to the minute and works out how much time has passed.", ["g2-time-5min"]),
  s("g3-graphs", 3, "data", "Picture and bar graphs", "Reads and draws scaled picture and bar graphs and answers questions from them.", ["g2-add-sub-100"]),

  // Grade 4
  s("g4-place-value-million", 4, "number", "Place value to one million", "Reads, compares and rounds multi-digit numbers and knows each place is ten times the one to its right.", ["g3-round-10-100"]),
  s("g4-add-sub-multidigit", 4, "operations", "Multi-digit addition and subtraction", "Adds and subtracts multi-digit numbers accurately with the standard method.", ["g2-add-sub-1000"]),
  s("g4-mult-multidigit", 4, "operations", "Multi-digit multiplication", "Multiplies up to four digits by one digit and two digits by two digits, explaining with place value or area models.", ["g3-mult-facts", "g4-place-value-million"]),
  s("g4-div-long", 4, "operations", "Division with remainders", "Divides up to four digits by one digit and interprets the remainder.", ["g3-div-facts", "g4-mult-multidigit"]),
  s("g4-factors-multiples", 4, "number", "Factors, multiples and primes", "Lists factor pairs and multiples and decides whether a number is prime or composite.", ["g3-mult-facts"]),
  s("g4-fractions-equivalent", 4, "fractions", "Equivalent fractions", "Generates equivalent fractions and compares fractions with different denominators.", ["g3-fractions-compare-same", "g3-mult-facts"]),
  s("g4-fractions-add-sub-like", 4, "fractions", "Adding fractions with like denominators", "Adds and subtracts fractions and mixed numbers that share a denominator.", ["g4-fractions-equivalent"]),
  s("g4-fractions-mult-whole", 4, "fractions", "Multiplying a fraction by a whole number", "Multiplies a fraction by a whole number and explains it as repeated addition.", ["g4-fractions-add-sub-like", "g3-mult-concept"]),
  s("g4-decimals-concept", 4, "fractions", "Tenths and hundredths", "Writes tenths and hundredths as decimals and compares decimals to hundredths.", ["g4-fractions-equivalent"]),
  s("g4-angles", 4, "geometry", "Angles and lines", "Measures and draws angles, recognises parallel and perpendicular lines and classifies shapes by them.", ["k-shapes"]),
  s("g4-unit-conversion", 4, "geometry", "Converting units", "Converts larger units to smaller ones within one measurement system.", ["g4-mult-multidigit"]),

  // Grade 5
  s("g5-decimals-place-value", 5, "fractions", "Decimal place value", "Reads, compares and rounds decimals to thousandths.", ["g4-decimals-concept", "g4-place-value-million"]),
  s("g5-decimals-add-sub", 5, "fractions", "Adding and subtracting decimals", "Adds and subtracts decimals to hundredths, lining up place values.", ["g5-decimals-place-value", "g4-add-sub-multidigit"]),
  s("g5-decimals-mult-div", 5, "fractions", "Multiplying and dividing decimals", "Multiplies and divides decimals to hundredths and places the decimal point by reasoning.", ["g5-decimals-add-sub", "g4-mult-multidigit", "g4-div-long"]),
  s("g5-fractions-add-sub-unlike", 5, "fractions", "Adding fractions with unlike denominators", "Adds and subtracts fractions and mixed numbers by finding a common denominator.", ["g4-fractions-add-sub-like", "g4-factors-multiples"]),
  s("g5-fractions-multiply", 5, "fractions", "Multiplying fractions", "Multiplies fractions and mixed numbers and predicts whether the product is bigger or smaller.", ["g4-fractions-mult-whole"]),
  s("g5-fractions-divide-unit", 5, "fractions", "Dividing with unit fractions", "Divides a whole number by a unit fraction and a unit fraction by a whole number.", ["g5-fractions-multiply", "g3-div-concept"]),
  s("g5-order-of-operations", 5, "algebra", "Order of operations", "Evaluates expressions with parentheses and writes expressions for described calculations.", ["g3-word-problems-mult-div"]),
  s("g5-div-2digit", 5, "operations", "Dividing by two-digit numbers", "Divides up to four digits by a two-digit divisor.", ["g4-div-long"]),
  s("g5-volume", 5, "geometry", "Volume of rectangular prisms", "Finds volume by counting unit cubes and with length × width × height.", ["g3-area-perimeter", "g4-mult-multidigit"]),
  s("g5-coordinate-plane-q1", 5, "geometry", "Plotting points", "Plots and reads points in the first quadrant and interprets them in context.", ["g3-graphs"]),

  // Grade 6
  s("g6-ratios", 6, "ratios", "Ratios", "Describes a relationship as a ratio and finds equivalent ratios with tables or diagrams.", ["g4-fractions-equivalent", "g3-mult-facts"]),
  s("g6-unit-rates", 6, "ratios", "Unit rates", "Finds and uses unit rates such as price per item or miles per hour.", ["g6-ratios", "g5-decimals-mult-div"]),
  s("g6-percent", 6, "ratios", "Percent", "Treats percent as a rate per 100 and finds a part, a whole or a percent.", ["g6-ratios", "g5-decimals-mult-div"]),
  s("g6-fractions-divide", 6, "fractions", "Dividing fractions", "Divides a fraction by a fraction and explains why the method works.", ["g5-fractions-divide-unit"]),
  s("g6-gcf-lcm", 6, "number", "Greatest common factor and least common multiple", "Finds the GCF and LCM of two numbers and uses them in problems.", ["g4-factors-multiples"]),
  s("g6-negative-numbers", 6, "number", "Negative numbers", "Places integers on a number line, orders them and explains absolute value.", ["g4-place-value-million"]),
  s("g6-exponents", 6, "algebra", "Exponents", "Writes and evaluates whole-number powers.", ["g5-order-of-operations"]),
  s("g6-expressions", 6, "algebra", "Algebraic expressions", "Writes and evaluates expressions with variables and uses the distributive property to rewrite them.", ["g5-order-of-operations", "g6-exponents"]),
  s("g6-one-step-equations", 6, "algebra", "One-step equations", "Solves equations such as x + 7 = 12 and 4x = 20 and writes simple inequalities.", ["g6-expressions"]),
  s("g6-area-polygons", 6, "geometry", "Area of triangles and polygons", "Finds the area of triangles, parallelograms and trapezoids, and surface area from nets.", ["g3-area-perimeter", "g5-fractions-multiply"]),
  s("g6-coordinate-plane-4q", 6, "geometry", "The four-quadrant coordinate plane", "Plots points with negative coordinates and finds horizontal and vertical distances.", ["g5-coordinate-plane-q1", "g6-negative-numbers"]),
  s("g6-stats-center", 6, "data", "Mean, median and range", "Summarises data with mean, median, mode and range and reads dot plots and histograms.", ["g5-decimals-mult-div"]),

  // Grade 7
  s("g7-integer-operations", 7, "number", "Operations with negative numbers", "Adds, subtracts, multiplies and divides positive and negative rational numbers.", ["g6-negative-numbers", "g5-fractions-add-sub-unlike"]),
  s("g7-proportional-relationships", 7, "ratios", "Proportional relationships", "Decides whether a relationship is proportional, finds the constant and writes y = kx.", ["g6-unit-rates"]),
  s("g7-percent-problems", 7, "ratios", "Percent problems", "Solves problems with percent change, tax, tips, discounts and simple interest.", ["g6-percent", "g7-proportional-relationships"]),
  s("g7-expressions-linear", 7, "algebra", "Simplifying linear expressions", "Combines like terms, expands and factors linear expressions.", ["g6-expressions", "g7-integer-operations"]),
  s("g7-two-step-equations", 7, "algebra", "Two-step equations and inequalities", "Solves equations such as 3x + 4 = 19 and 2(x − 5) = 8 and graphs inequality solutions.", ["g6-one-step-equations", "g7-expressions-linear"]),
  s("g7-scale-drawings", 7, "geometry", "Scale drawings", "Finds actual lengths and areas from a scale drawing and redraws at a new scale.", ["g7-proportional-relationships"]),
  s("g7-circles", 7, "geometry", "Circles", "Finds circumference and area of circles and relates the two.", ["g6-area-polygons", "g5-decimals-mult-div"]),
  s("g7-angles-triangles", 7, "geometry", "Angle relationships", "Uses supplementary, complementary and vertical angles and the triangle angle sum to find unknown angles.", ["g4-angles", "g6-one-step-equations"]),
  s("g7-probability", 7, "data", "Probability", "Finds probabilities of simple and compound events and compares them with experiments.", ["g6-ratios", "g5-fractions-multiply"]),
  s("g7-sampling", 7, "data", "Samples and populations", "Explains why random samples are fair and uses them to compare two groups.", ["g6-stats-center"]),

  // Grade 8
  s("g8-exponent-rules", 8, "algebra", "Rules of exponents", "Uses the properties of integer exponents, including zero and negative exponents.", ["g6-exponents", "g7-integer-operations"]),
  s("g8-scientific-notation", 8, "number", "Scientific notation", "Writes and calculates with very large and very small numbers in scientific notation.", ["g8-exponent-rules", "g5-decimals-place-value"]),
  s("g8-roots-irrational", 8, "number", "Square roots and irrational numbers", "Evaluates square and cube roots and estimates irrational numbers on a number line.", ["g6-exponents"]),
  s("g8-linear-equations", 8, "algebra", "Multi-step linear equations", "Solves linear equations with variables on both sides and recognises no-solution and all-solution cases.", ["g7-two-step-equations"]),
  s("g8-slope", 8, "algebra", "Slope and y = mx + b", "Finds slope from a graph, table or two points and graphs lines from their equation.", ["g7-proportional-relationships", "g6-coordinate-plane-4q"]),
  s("g8-functions", 8, "algebra", "Functions", "Explains what a function is, compares functions shown in different ways and tells linear from nonlinear.", ["g8-slope"]),
  s("g8-systems", 8, "algebra", "Systems of equations", "Solves two linear equations together by graphing, substitution or elimination.", ["g8-linear-equations", "g8-slope"]),
  s("g8-pythagorean", 8, "geometry", "The Pythagorean theorem", "Finds missing side lengths in right triangles and distances between points.", ["g8-roots-irrational", "g7-angles-triangles"]),
  s("g8-transformations", 8, "geometry", "Transformations", "Describes translations, rotations, reflections and dilations and uses them to show congruence and similarity.", ["g6-coordinate-plane-4q", "g7-scale-drawings"]),
  s("g8-volume-round", 8, "geometry", "Volume of cylinders, cones and spheres", "Uses the volume formulas for cylinders, cones and spheres in problems.", ["g7-circles", "g5-volume"]),
  s("g8-scatter-plots", 8, "data", "Scatter plots", "Describes patterns in scatter plots and uses a line of fit to make predictions.", ["g8-slope", "g6-stats-center"]),
];
